import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TurnDirectionPopup } from '@/components/TurnDirectionPopup';
import { useThemeColor } from '@/hooks/use-theme-color';
import {
  clearStoredUserData,
  getTrackingStatus,
  handleAppBecameActive,
  initializeAllTracking,
  recordUserActivity,
  startBackgroundFetch,
  startBackgroundLocationTracking,
  stopAllTracking,
  stopBackgroundFetch,
  stopBackgroundLocationTracking,
  storeUserData
} from '@/utils/backgroundTasks';
import * as Haptics from 'expo-haptics';
import * as Location from "expo-location";
import * as Notifications from 'expo-notifications';
import { Magnetometer } from "expo-sensors";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Animated, AppState, AppStateStatus, Dimensions, FlatList, Platform, StyleSheet, TextInput, TouchableOpacity } from "react-native";
import { PanGestureHandler, State } from 'react-native-gesture-handler';
import { io, Socket } from 'socket.io-client';

// Configure notification behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// --- Type definitions ---
interface User {
  id: string;
  username: string;
  password?: string;
  isOnline?: boolean;
  isAdmin?: boolean;
}

interface Notification {
  id?: string;
  msg: string;
  fromUserId?: string;
  toUserId?: string;
  distance?: number;
}

interface FriendLocation {
  distance: number;
  bearing: number;
}

interface MiniCompassProps {
  heading: number;
  friendBearing: number;
  friendName: string;
  distance: number;
  onClose: () => void;
}

interface ServerLocation {
  latitude: number;
  longitude: number;
  altitude?: number | null;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
}

// --- Configuration ---
const DEV_SERVER_IP = '192.168.1.6';

const getServerUrl = () => {
  if (Platform.OS === 'web') {
    return 'http://localhost:3001';
  } else {
    return `http://${DEV_SERVER_IP}:3001`;
  }
};

const SERVER_URL = getServerUrl();

// Helper function to initialize background location
const initializeBackgroundLocation = async (
  setBackgroundLocationEnabled: (enabled: boolean) => void,
  appState: AppStateStatus
) => {
  try {
    // Request background location permissions
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    if (foregroundStatus !== 'granted') {
      Alert.alert(
        'Location Permission Required',
        'This app needs location permission to notify you when friends are nearby, even when the app is closed.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Grant Permission', onPress: () => Location.requestForegroundPermissionsAsync() }
        ]
      );
      return;
    }

    const { status: backgroundStatus } = await Location.requestBackgroundPermissionsAsync();
    if (backgroundStatus === 'granted') {
      setBackgroundLocationEnabled(true);
      console.log('Background location permission granted');
      
      // Only start background tracking if app is active (foreground service can only start when app is active)
      if (appState === 'active') {
        console.log('App is active - starting background location tracking');
        await startBackgroundLocationTracking();
        await startBackgroundFetch();
      } else {
        console.log('App is not active - only starting background fetch, location tracking will start when app becomes active');
        await startBackgroundFetch();
      }
    } else {
      Alert.alert(
        'Background Location Permission',
        'To receive notifications when friends are nearby while the app is closed, please enable "Allow all the time" location permission in your device settings.',
        [
          { text: 'Maybe Later', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Location.requestBackgroundPermissionsAsync() }
        ]
      );
    }
  } catch (error) {
    console.error('Error initializing background location:', error);
  }
};

// Function to load users from backend
const loadUsersFromServer = async (): Promise<User[]> => {
  try {
    console.log('Loading user configuration from server...');
    const response = await fetch(`${SERVER_URL}/api/config/users`);
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    
    if (data.success && data.users) {
      console.log(' User configuration loaded from server:', data.users.length, 'users');
      return data.users.map((user: any) => ({
        id: user.id,
        username: user.username,
        isAdmin: user.isAdmin
      }));
    } else {
      throw new Error('Invalid response format from server');
    }
  } catch (error) {
    console.error(' Error loading config from server:', error);
    throw error;
  }
};

// Single Incoming Notification Component
interface SingleIncomingNotificationProps {
  notification: Notification;
  onComplete: (id: string) => void;
  onDismiss: (id: string) => void;
}

function SingleIncomingNotification({ notification, onComplete, onDismiss }: SingleIncomingNotificationProps) {
  const translateY = useRef(new Animated.Value(100)).current;
  const translateX = useRef(new Animated.Value(0)).current; // For swipe gestures
  const autoSlideX = useRef(new Animated.Value(0)).current; // For auto-slide-out
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.8)).current;
  const screenWidth = Dimensions.get('window').width;
  const screenHeight = Dimensions.get('window').height;

  useEffect(() => {
    // Position notification in the lower 10% of the screen
    const lower10Percent = screenHeight * 0.1; // 10% of screen height
    const targetY = -lower10Percent; // Move up by 10% of screen height
    
    // Start animation immediately
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: targetY, // Position in lower 10% of screen
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        tension: 100,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();

    // Auto-remove after 3 seconds with slide out animation
    const timer = setTimeout(() => {
      Animated.timing(autoSlideX, {
        toValue: screenWidth, // Slide out to the right
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        onComplete(notification.id!);
      });
    }, 3000); // Show for 3 seconds

    return () => clearTimeout(timer);
  }, [notification.id, onComplete, translateY, translateX, autoSlideX, opacity, scale, screenWidth, screenHeight]);

  const handleDismiss = () => {
    onDismiss(notification.id!);
  };

  // Handle swipe gesture for dismissing
  const onGestureEvent = Animated.event(
    [{ nativeEvent: { translationX: translateX } }],
    { useNativeDriver: true }
  );

  const onHandlerStateChange = useCallback((event: any) => {
    if (event.nativeEvent.state === State.END) {
      const { translationX, velocityX } = event.nativeEvent;
      
      if (translationX > 100 || velocityX > 500) {
        // Swipe right to dismiss
        Animated.timing(translateX, {
          toValue: screenWidth,
          duration: 200,
          useNativeDriver: true,
        }).start(() => {
          onDismiss(notification.id!);
        });
      } else if (translationX < -100 || velocityX < -500) {
        // Swipe left to dismiss
        Animated.timing(translateX, {
          toValue: -screenWidth,
          duration: 200,
          useNativeDriver: true,
        }).start(() => {
          onDismiss(notification.id!);
        });
      } else {
        // Return to original position
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      }
    }
  }, [translateX, screenWidth, notification.id, onDismiss]);

  return (
    <PanGestureHandler
      onGestureEvent={onGestureEvent}
      onHandlerStateChange={onHandlerStateChange}
    >
      <Animated.View
        style={[
          styles.singleIncomingNotificationContainer,
          {
            transform: [
              { translateY },
              { translateX: Animated.add(translateX, autoSlideX) }, // Combine swipe and auto-slide
              { scale }
            ],
            opacity,
            zIndex: 1000, // Single notification always on top
          }
        ]}
      >
        <ThemedText style={styles.risingIncomingNotificationText}>
          {notification.msg}
        </ThemedText>
        <TouchableOpacity
          style={styles.risingNotificationDismissButton}
          onPress={handleDismiss}
        >
          <ThemedText style={styles.risingNotificationDismissText}>×</ThemedText>
        </TouchableOpacity>
      </Animated.View>
    </PanGestureHandler>
  );
}

// Mini Compass Component
function MiniCompass({ heading, friendBearing, friendName, distance, onClose }: MiniCompassProps) {
  const borderColor = useThemeColor({ light: '#ddd', dark: '#444' }, 'text');
  const backgroundColor = useThemeColor({ light: '#f8f9fa', dark: '#2a2a2a' }, 'background');
  const textColor = useThemeColor({}, 'text');
  const accentColor = useThemeColor({ light: '#007AFF', dark: '#0A84FF' }, 'tint');

  const compassSize = 120;
  const center = compassSize / 2;
  
  const angleDiff = friendBearing - heading;
  const friendAngle = (angleDiff * Math.PI) / 180;
  const friendX = center + (center - 20) * Math.sin(friendAngle);
  const friendY = center - (center - 20) * Math.cos(friendAngle);

  // Calculate turn direction and intensity
  const turnDirection = angleDiff > 0 ? 'right' : 'left';
  const turnAngle = Math.abs(angleDiff);
  const isCloseToTarget = turnAngle < 15; // Within 15 degrees

  return (
    <ThemedView style={[styles.compassContainer, { backgroundColor, borderColor }]}>
      <TouchableOpacity 
        style={[styles.compassCloseButton, { backgroundColor: 'rgba(0,0,0,0.1)' }]}
        onPress={onClose}
      >
        <ThemedText style={[styles.compassCloseButtonText, { color: textColor }]}>×</ThemedText>
      </TouchableOpacity>
      
      <ThemedText style={[styles.compassTitle, { color: textColor }]}>
        Direction to {friendName}
      </ThemedText>
      <ThemedText style={[styles.compassDistance, { color: textColor }]}>
        {distance.toFixed(1)} km away
      </ThemedText>
      
      <ThemedView style={[styles.compass, { width: compassSize, height: compassSize, borderColor }]}>
        {/* North indicator */}
        <ThemedView style={[styles.northIndicator, { borderColor }]} />
        
        {/* Red marker for sender (you) - always at the top */}
        <ThemedView 
          style={[
            styles.senderIndicator, 
            { 
              backgroundColor: '#FF4444',
              borderColor: '#FFFFFF',
              borderWidth: 2
            }
          ]} 
        />
        
        {/* Friend indicator (blue) */}
        <ThemedView 
          style={[
            styles.friendIndicator, 
            { 
              left: friendX - 8, 
              top: friendY - 8,
              backgroundColor: accentColor,
              borderColor: '#FFFFFF',
              borderWidth: 2
            }
          ]} 
        />
        
        {/* Center dot */}
        <ThemedView style={[styles.centerDot, { backgroundColor: textColor }]} />
        
        {/* Turn direction arrow */}
        {!isCloseToTarget && (
          <ThemedView 
            style={[
              styles.turnArrow,
              {
                backgroundColor: turnDirection === 'right' ? '#4CAF50' : '#FF9800'
              }
            ]}
          >
            <ThemedText style={styles.turnArrowText}>
              {turnDirection === 'right' ? '→' : '←'}
            </ThemedText>
          </ThemedView>
        )}
        
        {/* Compass labels */}
        <ThemedText style={[styles.compassLabel, styles.northLabel, { color: textColor }]}>N</ThemedText>
        <ThemedText style={[styles.compassLabel, styles.eastLabel, { color: textColor }]}>E</ThemedText>
        <ThemedText style={[styles.compassLabel, styles.southLabel, { color: textColor }]}>S</ThemedText>
        <ThemedText style={[styles.compassLabel, styles.westLabel, { color: textColor }]}>W</ThemedText>
      </ThemedView>
      
      <ThemedText style={[styles.compassInstruction, { color: textColor }]}>
        {isCloseToTarget ? 
          `🎯 You're facing ${friendName}!` : 
          `Turn ${turnDirection} ${turnAngle.toFixed(0)}° to face ${friendName}`
        }
      </ThemedText>
      
      {/* Visual turn indicator */}
      <ThemedView style={styles.turnIndicatorContainer}>
        <ThemedView style={[styles.turnIndicator, { backgroundColor: isCloseToTarget ? '#4CAF50' : (turnDirection === 'right' ? '#4CAF50' : '#FF9800') }]}>
          <ThemedText style={styles.turnIndicatorText}>
            {isCloseToTarget ? '✓' : (turnDirection === 'right' ? '→' : '←')}
          </ThemedText>
        </ThemedView>
        <ThemedText style={[styles.turnIndicatorLabel, { color: textColor }]}>
          {isCloseToTarget ? 'Aligned!' : `Turn ${turnDirection}`}
        </ThemedText>
      </ThemedView>
    </ThemedView>
  );
}

export default function HomeScreen() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [heading, setHeading] = useState<number>(0);
  const [location, setLocation] = useState<Location.LocationObjectCoords | null>(null);
  const [incomingNotification, setIncomingNotification] = useState<Notification | null>(null);
  const [successNotification, setSuccessNotification] = useState<Notification | null>(null);
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [selectedFriend, setSelectedFriend] = useState<User | null>(null);
  const [friendLocations, setFriendLocations] = useState<Record<string, ServerLocation>>({});
  const [onlineUsers, setOnlineUsers] = useState<User[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [, setExpoPushToken] = useState<string | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [configLoaded, setConfigLoaded] = useState<boolean>(false);
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const [backgroundLocationEnabled, setBackgroundLocationEnabled] = useState<boolean>(false);
  const [trackingStatus, setTrackingStatus] = useState<any>(null);
  const [showTurnDirection, setShowTurnDirection] = useState<boolean>(false);
  const [turnDirectionData, setTurnDirectionData] = useState<{
    direction: 'left' | 'right' | 'straight';
    angle: number;
    distance: number;
    friendName: string;
  } | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const translateX = useRef(new Animated.Value(0)).current;
  const successTranslateX = useRef(new Animated.Value(0)).current;
  const screenWidth = Dimensions.get('window').width;

  // Handler for removing completed incoming notification
  const handleIncomingNotificationComplete = (id: string) => {
    setIncomingNotification(null);
  };

  // Handler for dismissing incoming notification
  const handleIncomingNotificationDismiss = (id: string) => {
    setIncomingNotification(null);
  };

  // Theme colors
  const backgroundColor = useThemeColor({}, 'background');
  const textColor = useThemeColor({}, 'text');
  const borderColor = useThemeColor({ light: '#ddd', dark: '#444' }, 'text');
  const cardBackgroundColor = useThemeColor({ light: '#f5f5f5', dark: '#2a2a2a' }, 'background');
  const placeholderTextColor = useThemeColor({ light: '#666', dark: '#999' }, 'text');
  const accentColor = useThemeColor({ light: '#007AFF', dark: '#0A84FF' }, 'tint');

  // Load configuration from server
  useEffect(() => {
    const loadConfig = async () => {
      try {
        const userList = await loadUsersFromServer();
        setUsers(userList);
        setConfigLoaded(true);
        console.log(' Configuration loaded:', userList.length, 'users');
      } catch (error) {
        console.error(' Error loading configuration:', error);
        setConfigLoaded(true); // Still set to true to show fallback UI
        // Show error to user that server is unavailable
        setConnectionError('Unable to load user configuration from server');
      }
    };

    loadConfig();
  }, []);

  // --- Socket.io setup ---
  useEffect(() => {
    console.log('Attempting to connect to server:', SERVER_URL);
    
    socketRef.current = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      timeout: 20000,
      forceNew: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
    });

    socketRef.current.on('connect', () => {
      console.log(' Connected to server successfully');
      setIsConnected(true);
      setConnectionError(null);
    });

    socketRef.current.on('disconnect', (reason) => {
      console.log(' Disconnected from server:', reason);
      setIsConnected(false);
      setConnectionError(`Disconnected: ${reason}`);
    });

    socketRef.current.on('connect_error', (error) => {
      console.error(' Connection error:', error);
      setIsConnected(false);
      setConnectionError(`Connection failed: ${error.message}`);
    });

    socketRef.current.on('reconnect', (attemptNumber) => {
      console.log(' Reconnected to server after', attemptNumber, 'attempts');
      setIsConnected(true);
      setConnectionError(null);
    });

    socketRef.current.on('reconnect_error', (error) => {
      console.error(' Reconnection failed:', error);
      setConnectionError(`Reconnection failed: ${error.message}`);
    });

    socketRef.current.on('onlineUsersUpdate', (users: User[]) => {
      setOnlineUsers(users);
    });

    socketRef.current.on('userLocationUpdate', (data: { userId: string, location: ServerLocation }) => {
      setFriendLocations(prev => ({
        ...prev,
        [data.userId]: data.location
      }));
    });

    // Handle wave sent successfully (sender only)
    socketRef.current.on('waveSent', (data: { fromUserId: string, toUserId: string, fromUsername: string, toUsername: string, message: string, distance: number }) => {
      // Show success notification (white notification)
      setSuccessNotification({
        id: Date.now().toString(),
        msg: ` Hi sent successfully to ${data.toUsername}!`,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        distance: data.distance
      });
      
      // Reset success animation position
      successTranslateX.setValue(0);
      
      // Auto-dismiss success notification after 3 seconds
      setTimeout(() => {
        setSuccessNotification(null);
        successTranslateX.setValue(0);
      }, 3000);
      
      // Haptic feedback for sender
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setTimeout(() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }, 150);
        }, 100);
      }
    });

    // Handle wave received (receiver only)
    socketRef.current.on('waveReceived', (data: { fromUserId: string, toUserId: string, fromUsername: string, message: string, distance: number }) => {
      // Show single incoming notification (replace any existing one)
      const newNotification: Notification = {
        id: Date.now().toString(),
        msg: `${data.fromUsername} ${data.message}`,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        distance: data.distance
      };
      
      setIncomingNotification(newNotification);

      setTimeout(() => {
        setIncomingNotification(null);
        successTranslateX.setValue(0);
      }, 3000);
      
      // Send push notification for receiver
      if (Platform.OS !== 'web') {
        console.log('Sending push notification for hi from:', data.fromUsername);
        sendPushNotification(
          ` Hi from ${data.fromUsername}!`,
          `${data.fromUsername} said hi to you from ${data.distance.toFixed(1)} km away`,
          'incoming'
        );
      }
      
      // Haptic feedback for receiver
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setTimeout(() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          setTimeout(() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }, 150);
        }, 100);
      }
    });

    socketRef.current.on('waveDirectionError', (data: { targetBearing: number, currentHeading: number, message: string }) => {
      Alert.alert("Turn Direction", data.message);
    });

    socketRef.current.on('waveError', (data: { message: string }) => {
      Alert.alert("Wave Error", data.message);
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, [translateX, successTranslateX]);

  // Join room when user logs in
  useEffect(() => {
    if (currentUser && socketRef.current && isConnected) {
      socketRef.current.emit('join', currentUser.id);
    }
  }, [currentUser, isConnected]);

  // --- Web location helper ---
  const getWebLocation = (): Promise<Location.LocationObjectCoords> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by this browser.'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            altitude: position.coords.altitude,
            accuracy: position.coords.accuracy,
            altitudeAccuracy: position.coords.altitudeAccuracy,
            heading: position.coords.heading,
            speed: position.coords.speed,
          });
        },
        (error) => {
          reject(error);
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 60000,
        }
      );
    });
  };

  // App state change monitoring
  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      console.log('App state changed from', appState, 'to', nextAppState);
      
      if (appState === 'active' && nextAppState.match(/inactive|background/)) {
        // App is going to background - only start background fetch, not location tracking
        if (currentUser && backgroundLocationEnabled) {
          console.log('App going to background - starting background fetch only');
          // Don't start location tracking here as it will fail when app is in background
          startBackgroundFetch().catch(error => {
            console.error('Failed to start background fetch when going to background:', error);
          });
        }
      } else if (appState.match(/inactive|background/) && nextAppState === 'active') {
        // App is coming to foreground - now we can start background location tracking
        if (currentUser && backgroundLocationEnabled) {
          console.log('App coming to foreground - handling app became active');
          handleAppBecameActive().catch(error => {
            console.error('Failed to handle app becoming active:', error);
          });
        }
      }
      
      setAppState(nextAppState);
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [appState, currentUser, backgroundLocationEnabled]);

  // Initialize background location permissions and tracking systems
  useEffect(() => {
    if (currentUser && location) {
      initializeBackgroundLocation(setBackgroundLocationEnabled, appState);
      initializeAllTracking();
    }
  }, [currentUser, location, appState]);

  // Update tracking status periodically
  useEffect(() => {
    if (!currentUser) return;

    const updateTrackingStatus = () => {
      setTrackingStatus(getTrackingStatus());
    };

    // Update immediately
    updateTrackingStatus();

    // Update every 5 seconds
    const interval = setInterval(updateTrackingStatus, 5000);

    return () => clearInterval(interval);
  }, [currentUser]);


  // Enhanced location subscription with background support
  useEffect(() => {
    (async () => {
      try {
        let coords: Location.LocationObjectCoords;
        
        if (Platform.OS === 'web') {
          coords = await getWebLocation();
        } else {
          let { status } = await Location.requestForegroundPermissionsAsync();
          if (status !== "granted") {
            Alert.alert("Permission Required", "Location permission is needed for the compass feature and to receive notifications when friends are nearby.");
            return;
          }
          let loc = await Location.getCurrentPositionAsync({});
          coords = loc.coords;
        }
        
        setLocation(coords);
        
        if (currentUser && socketRef.current && isConnected) {
          socketRef.current.emit('locationUpdate', {
            userId: currentUser.id,
            location: {
              latitude: coords.latitude,
              longitude: coords.longitude,
              altitude: coords.altitude,
              accuracy: coords.accuracy,
              heading: coords.heading,
              speed: coords.speed,
            }
          });
        }
        
      } catch (err) {
        console.error('Location error:', err);
        Alert.alert("Location Error", "Could not get your current location. Please enable location services.");
      }
    })();
  }, [currentUser, isConnected]);

  // Enhanced location updates with background support
  useEffect(() => {
    if (!currentUser || !location || !socketRef.current || !isConnected) return;

    const interval = setInterval(async () => {
      try {
        // Get fresh location data
        let coords: Location.LocationObjectCoords;
        
        if (Platform.OS === 'web') {
          coords = await getWebLocation();
        } else {
          const loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          coords = loc.coords;
        }
        
        setLocation(coords);
        
        socketRef.current?.emit('locationUpdate', {
          userId: currentUser.id,
          location: {
            latitude: coords.latitude,
            longitude: coords.longitude,
            altitude: coords.altitude,
            accuracy: coords.accuracy,
            heading: coords.heading,
            speed: coords.speed,
          }
        });
      } catch (error) {
        console.error('Error updating location:', error);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [currentUser, location, isConnected]);

  // Cleanup background tasks when user logs out
  useEffect(() => {
    if (!currentUser) {
      stopBackgroundLocationTracking();
      stopBackgroundFetch();
      stopAllTracking();
      setBackgroundLocationEnabled(false);
      setTrackingStatus(null);
    }
  }, [currentUser]);

  // --- Compass subscription ---
  useEffect(() => {
    if (Platform.OS === 'web') {
      const interval = setInterval(() => {
        setHeading(prev => (prev + 1) % 360);
      }, 1000);
      
      return () => clearInterval(interval);
    } else {
      Magnetometer.setUpdateInterval(1000);
      const sub = Magnetometer.addListener((data) => {
        let angle = Math.atan2(data.y, data.x) * (180 / Math.PI);
        if (angle < 0) angle += 360;
        setHeading(angle);
      });
      return () => sub && sub.remove();
    }
  }, []);

  // --- Notification setup ---
  useEffect(() => {
    registerForPushNotificationsAsync().then(token => {
      if (token) {
        setExpoPushToken(token);
        console.log('Push notification token:', token);
      }
    });

    const notificationListener = Notifications.addNotificationReceivedListener(notification => {
      console.log('Notification received:', notification);
    });

    const responseListener = Notifications.addNotificationResponseReceivedListener(response => {
      console.log('Notification response:', response);
    });

    return () => {
      notificationListener.remove();
      responseListener.remove();
    };
  }, []);

  // --- Helpers ---
  async function handleLogin() {
    const { username, password } = loginForm;
    if (!username || !password) {
      Alert.alert("Error", "Please enter both username and password");
      return;
    }

    // Record user activity on login
    recordUserActivity();
    setIsLoading(true);
    
    try {
      console.log('Attempting login to:', `${SERVER_URL}/api/auth/login`);
      
      const response = await fetch(`${SERVER_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
      });

      console.log('Login response status:', response.status);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      console.log('Login response data:', data);

      if (data.success && data.user) {
        const user: User = {
          id: data.user.id,
          username: data.user.username,
          isAdmin: data.user.isAdmin === 1,
        };
        setCurrentUser(user);
        setLoginForm({ username: "", password: "" });
        
        // Store user data in AsyncStorage for background tasks
        await storeUserData({
          userId: data.user.id,
          username: data.user.username,
          isAdmin: data.user.isAdmin === 1
        });
        
        // Initialize background location after successful login
        setTimeout(() => {
          initializeBackgroundLocation(setBackgroundLocationEnabled, appState);
        }, 1000);
        loadFriendLocations();
        loadNotifications(data.user.id);
      } else {
        Alert.alert("Error", data.message || "Invalid username or password");
      }
    } catch (error: any) {
      console.error('Login error:', error);
      Alert.alert("Error", `Could not connect to server: ${error.message}. Please check if the server is running on ${SERVER_URL}`);
    } finally {
      setIsLoading(false);
    }
  }

  async function logout() {
    if (currentUser) {
      try {
        await fetch(`${SERVER_URL}/api/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ userId: currentUser.id }),
        });
      } catch (error) {
        console.error('Logout error:', error);
      }
    }
    
    // Clear stored user data from AsyncStorage
    await clearStoredUserData();
    
    setCurrentUser(null);
    setIncomingNotification(null);
    setSuccessNotification(null);
    setSelectedFriend(null);
    setFriendLocations({});
    setOnlineUsers([]);
    
    // Stop all background tracking
    await stopAllTracking();
    await stopBackgroundLocationTracking();
    await stopBackgroundFetch();
    
    // Disconnect socket
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }

  async function loadFriendLocations() {
    try {
      const response = await fetch(`${SERVER_URL}/api/locations`);
      const data = await response.json();
      
      if (data.success) {
        setFriendLocations(data.locations);
      }
      } catch (err) {
        console.error('Load locations error:', err);
      }
  }

  async function loadNotifications(userId: string) {
    try {
      const response = await fetch(`${SERVER_URL}/api/notifications/${userId}`);
      const data = await response.json();
      
      if (data.success) {
        // No longer using latestNotification - using incomingNotifications queue instead
        // Could potentially load historical notifications into the queue here if needed
      }
    } catch (error) {
      console.error('Load notifications error:', error);
    }
  }

  function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180);
    const x =
      Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
      Math.sin((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.cos(dLon);
    let brng = (Math.atan2(y, x) * 180) / Math.PI;
    return (brng + 360) % 360;
  }

  function directionArrow(angle: number): string {
    if (angle < 22.5 || angle >= 337.5) return " North";
    if (angle < 67.5) return " NE";
    if (angle < 112.5) return " East";
    if (angle < 157.5) return " SE";
    if (angle < 202.5) return " South";
    if (angle < 247.5) return " SW";
    if (angle < 292.5) return " West";
    return " NW";
  }

  function waveAt(friend: User) {
    if (!location) {
      Alert.alert("Location Required", "Please wait for location to be detected.");
      return;
    }

    if (!currentUser || !socketRef.current || !isConnected) {
      Alert.alert("Connection Error", "Not connected to server.");
      return;
    }

    // Record user activity when they wave
    recordUserActivity();

    socketRef.current.emit('wave', {
      fromUserId: currentUser.id,
      toUserId: friend.id,
      heading: heading
    });
  }

  function getFriendLocation(friend: User): FriendLocation | null {
    const friendLocation = friendLocations[friend.id];
    if (!friendLocation || !location) return null;

    const dist = distanceKm(location.latitude, location.longitude, friendLocation.latitude, friendLocation.longitude);
    const brng = bearing(location.latitude, location.longitude, friendLocation.latitude, friendLocation.longitude);
    
    return { distance: dist, bearing: brng };
  }

  function showTurnDirectionPopup(friend: User) {
    const friendLocation = getFriendLocation(friend);
    if (!friendLocation || !location) return;

    const angleDiff = friendLocation.bearing - heading;
    const turnAngle = Math.abs(angleDiff);
    
    let direction: 'left' | 'right' | 'straight';
    if (turnAngle < 15) {
      direction = 'straight';
    } else {
      direction = angleDiff > 0 ? 'right' : 'left';
    }

    setTurnDirectionData({
      direction,
      angle: turnAngle,
      distance: friendLocation.distance,
      friendName: friend.username
    });
    setShowTurnDirection(true);
  }


  // Handle swipe gesture for success notification
  const onSuccessGestureEvent = Animated.event(
    [{ nativeEvent: { translationX: successTranslateX } }],
    { useNativeDriver: true }
  );

  const onSuccessHandlerStateChange = useCallback((event: any) => {
    if (event.nativeEvent.state === State.END) {
      const { translationX, velocityX } = event.nativeEvent;
      
      if (translationX > 100 || velocityX > 500) {
        Animated.timing(successTranslateX, {
          toValue: screenWidth,
          duration: 200,
          useNativeDriver: true,
        }).start(() => {
          setSuccessNotification(null);
          successTranslateX.setValue(0);
        });
      } else {
        Animated.spring(successTranslateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      }
    }
  }, [successTranslateX, screenWidth]);

  // Get friends list based on current user's role
  const getFriendsList = (): User[] => {
    if (!currentUser || !configLoaded) return [];
    
    const isAdmin = currentUser.isAdmin;
    if (isAdmin) {
      // Admin sees all regular users
      return users.filter(user => !user.isAdmin);
    } else {
      // Regular users see only admin users
      return users.filter(user => user.isAdmin);
    }
  };

  // Update the status display to show appropriate information based on user role
  const getOnlineStatusText = () => {
    if (!currentUser) return "Not logged in";
    
    if (currentUser.isAdmin) {
      return `Online Users: ${onlineUsers.length}`;
    } else {
      // For regular users, show if admin is online
      const adminOnline = onlineUsers.some(user => user.isAdmin);
      return `Admin Status: ${adminOnline ? 'Online' : 'Offline'}`;
    }
  };

  // --- UI ---
  if (!configLoaded) {
    return (
      <ThemedView style={[styles.container, { backgroundColor }]}>
        <ThemedText type="title" style={styles.title}>Hi The App</ThemedText>
        <ThemedText type="subtitle" style={styles.subtitle}>Loading configuration...</ThemedText>
      </ThemedView>
    );
  }

  if (!currentUser) {
    return (
      <ThemedView style={[styles.container, { backgroundColor }]}>
        <ThemedText type="title" style={styles.title}>Hi The App</ThemedText>
        <ThemedText type="subtitle" style={styles.subtitle}>Login to start waving!</ThemedText>
        
        <ThemedView style={[styles.statusContainer, { backgroundColor: cardBackgroundColor }]}>
          <ThemedText style={[styles.statusText, { color: isConnected ? 'green' : 'red' }]}>
            Server: {isConnected ? 'Connected' : 'Disconnected'}
          </ThemedText>
          {connectionError && (
            <ThemedText style={[styles.statusText, { color: 'red', fontSize: 12 }]}>
              {connectionError}
            </ThemedText>
          )}
          <ThemedText style={[styles.statusText, { fontSize: 12, opacity: 0.7 }]}>
            Server URL: {SERVER_URL}
          </ThemedText>
          <ThemedText style={[styles.statusText, { fontSize: 12, opacity: 0.7 }]}>
            Platform: {Platform.OS}
          </ThemedText>
        </ThemedView>
        
        <ThemedView style={styles.formContainer}>
          <TextInput
            style={[styles.input, { borderColor, color: textColor }]}
            placeholder="Username"
            placeholderTextColor={placeholderTextColor}
            value={loginForm.username}
            onChangeText={(text) => setLoginForm({ ...loginForm, username: text })}
            autoCapitalize="none"
            editable={!isLoading}
          />
          <TextInput
            style={[styles.input, { borderColor, color: textColor }]}
            placeholder="Password"
            placeholderTextColor={placeholderTextColor}
            value={loginForm.password}
            onChangeText={(text) => setLoginForm({ ...loginForm, password: text })}
            secureTextEntry
            editable={!isLoading}
          />
          <TouchableOpacity 
            style={[
              styles.loginButton, 
              { 
                backgroundColor: isLoading || !isConnected ? '#ccc' : accentColor,
                borderColor: accentColor 
              }
            ]}
            onPress={handleLogin} 
            disabled={isLoading || !isConnected}
            activeOpacity={0.8}
          >
            <ThemedText style={[styles.loginButtonText, { color: 'white' }]}>
              {isLoading ? "Logging in..." : "Login"}
            </ThemedText>
          </TouchableOpacity>
        </ThemedView>
      </ThemedView>
    );
  }

  const isAdmin = currentUser.isAdmin;
  const friendsList = getFriendsList();

  return (
    <ThemedView style={[styles.container, { backgroundColor }]}>
      {/* Enhanced status indicators */}
      {currentUser && (
        <ThemedView style={[styles.statusBar, { backgroundColor: cardBackgroundColor }]}>
          <ThemedText style={[styles.statusText, { color: textColor }]}>
            Background notifications: {backgroundLocationEnabled ? '✅ Enabled' : '❌ Disabled'}
          </ThemedText>
          {trackingStatus && (
            <>
              <ThemedText style={[styles.statusText, { color: textColor }]}>
                User activity: {trackingStatus.inactivity.isActive ? '🟢 Active' : '🔴 Inactive'}
                {!trackingStatus.inactivity.isActive && ` (${Math.round(trackingStatus.inactivity.inactiveTime / (60 * 1000))}m)`}
              </ThemedText>
              <ThemedText style={[styles.statusText, { color: textColor }]}>
                Device motion: {trackingStatus.orientation.isTracking ? 
                  (trackingStatus.orientation.isMoving ? '🚶 Moving' : '⏸️ Still') : 
                  '❌ Not tracking'}
              </ThemedText>
            </>
          )}
        </ThemedView>
      )}
      <ThemedView style={styles.header}>
        <ThemedText type="title" style={styles.title}>Hi, {currentUser.username}!</ThemedText>
        <TouchableOpacity style={styles.logoutButton} onPress={logout}>
          <ThemedText style={styles.logoutText}>Logout</ThemedText>
        </TouchableOpacity>
      </ThemedView>

      <ThemedView style={[styles.statusContainer, { backgroundColor: cardBackgroundColor }]}>
        <ThemedText style={[styles.statusText, { color: isConnected ? 'green' : 'red' }]}>
          Server: {isConnected ? 'Connected' : 'Disconnected'}
        </ThemedText>
        {connectionError && (
          <ThemedText style={[styles.statusText, { color: 'red', fontSize: 12 }]}>
            {connectionError}
          </ThemedText>
        )}
        <ThemedText style={styles.statusText}>Heading: {heading.toFixed(0)}</ThemedText>
        <ThemedText style={styles.statusText}>
          Location: {location ? `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}` : "Loading..."}
        </ThemedText>
        <ThemedText style={styles.statusText}>{getOnlineStatusText()}</ThemedText>
        <ThemedText style={[styles.statusText, { color: isAdmin ? '#007AFF' : '#666' }]}>
          Role: {isAdmin ? 'Admin' : 'User'}
        </ThemedText>
      </ThemedView>

      {/* Mini Compass */}
      {selectedFriend && location && (
        <MiniCompass
          heading={heading}
          friendBearing={getFriendLocation(selectedFriend)?.bearing || 0}
          friendName={selectedFriend.username}
          distance={getFriendLocation(selectedFriend)?.distance || 0}
          onClose={() => setSelectedFriend(null)}
        />
      )}

      {/* White Success Notification */}
      {successNotification && (
        <PanGestureHandler
          onGestureEvent={onSuccessGestureEvent}
          onHandlerStateChange={onSuccessHandlerStateChange}
        >
          <Animated.View
            style={[
              styles.successNotificationContainer,
              { transform: [{ translateX: successTranslateX }] }
            ]}
          >
            <ThemedText style={styles.successNotificationText}>
              {successNotification.msg}
            </ThemedText>
            <TouchableOpacity
              style={styles.dismissButton}
              onPress={() => {
                Animated.timing(successTranslateX, {
                  toValue: screenWidth,
                  duration: 200,
                  useNativeDriver: true,
                }).start(() => {
                  setSuccessNotification(null);
                  successTranslateX.setValue(0);
                });
              }}
            >
              <ThemedText style={styles.dismissButtonText}></ThemedText>
            </TouchableOpacity>
          </Animated.View>
        </PanGestureHandler>
      )}

      {/* Single Incoming Notification */}
      {incomingNotification && (
        <SingleIncomingNotification
          key={incomingNotification.id}
          notification={incomingNotification}
          onComplete={handleIncomingNotificationComplete}
          onDismiss={handleIncomingNotificationDismiss}
        />
      )}

      {/* Turn Direction Popup */}
      {turnDirectionData && (
        <TurnDirectionPopup
          visible={showTurnDirection}
          direction={turnDirectionData.direction}
          angle={turnDirectionData.angle}
          distance={turnDirectionData.distance}
          friendName={turnDirectionData.friendName}
          onClose={() => setShowTurnDirection(false)}
          onDismiss={() => {
            setShowTurnDirection(false);
            setTurnDirectionData(null);
          }}
        />
      )}

      <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>Friends</ThemedText>
      <FlatList
        data={friendsList}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const friendLocation = getFriendLocation(item);
          const isOnline = onlineUsers.some(user => user.id === item.id);
          return (
            <ThemedView style={[styles.friendItem, { borderColor }]}>
              <ThemedView style={styles.friendInfo}>
                <ThemedView style={styles.friendNameContainer}>
                  <ThemedText style={[styles.friendName, { color: textColor }]}>{item.username}</ThemedText>
                  <ThemedView style={[styles.onlineIndicator, { backgroundColor: isOnline ? 'green' : 'gray' }]} />
                  {item.isAdmin && (
                    <ThemedView style={[styles.adminBadge, { backgroundColor: '#007AFF' }]}>
                      <ThemedText style={[styles.adminBadgeText, { color: 'white' }]}>ADMIN</ThemedText>
                    </ThemedView>
                  )}
                </ThemedView>
                {friendLocation && (
                  <ThemedText style={[styles.friendDistance, { color: textColor }]}>
                    {friendLocation.distance.toFixed(1)} km  {directionArrow(friendLocation.bearing)}
                  </ThemedText>
                )}
              </ThemedView>
              <ThemedView style={styles.friendActions}>
                <TouchableOpacity 
                  style={[
                    styles.hiButton, 
                    { 
                      backgroundColor: isOnline ? accentColor : '#ccc',
                      opacity: (!friendLocation || !isConnected) ? 0.5 : 1
                    }
                  ]}
                  onPress={() => {
                    recordUserActivity();
                    waveAt(item);
                  }} 
                  disabled={!friendLocation || !isConnected}
                >
                  <ThemedText style={[styles.hiButtonText, { color: isOnline ? 'white' : '#666' }]}>
                    Hi!
                  </ThemedText>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.compassButton, { borderColor }]}
                  onPress={() => {
                    recordUserActivity();
                    setSelectedFriend(selectedFriend?.id === item.id ? null : item);
                  }}
                  disabled={!friendLocation}
                >
                  <ThemedText style={[styles.compassButtonText, { color: textColor }]}>
                    {selectedFriend?.id === item.id ? 'Hide' : 'Show'} Compass
                  </ThemedText>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.directionButton, { borderColor }]}
                  onPress={() => {
                    recordUserActivity();
                    showTurnDirectionPopup(item);
                  }}
                  disabled={!friendLocation}
                >
                  <ThemedText style={[styles.directionButtonText, { color: textColor }]}>
                    Direction
                  </ThemedText>
                </TouchableOpacity>
              </ThemedView>
            </ThemedView>
          );
        }}
      />

    </ThemedView>
  );
}

// Helper function to register for push notifications
async function registerForPushNotificationsAsync() {
  let token;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  console.log('Existing notification permission status:', existingStatus);
  let finalStatus = existingStatus;
  
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
    console.log('Requested notification permission status:', status);
  }
  
  if (finalStatus !== 'granted') {
    console.log('Failed to get push token for push notification!');
    return;
  }
  
  try {
    // Try to get the push token, but handle the projectId error gracefully
    token = (await Notifications.getExpoPushTokenAsync()).data;
    console.log('Got push token:', token);
  } catch (error: any) {
    console.error('Error getting push token:', error);
    
    // If it's a projectId error, we can still use local notifications
    if (error.message && error.message.includes('projectId')) {
      console.log('Push notifications require projectId configuration. Using local notifications only.');
      return null; // Return null to indicate we can't get push token but can still use local notifications
    }
  }

  return token;
}

// Helper function to send push notification
async function sendPushNotification(title: string, body: string, type: 'success' | 'incoming' = 'incoming') {
  try {
    console.log('Scheduling notification:', title, body);
    
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      console.log('No notification permission, requesting...');
      const { status: newStatus } = await Notifications.requestPermissionsAsync();
      if (newStatus !== 'granted') {
        console.log('Still no permission after request');
        return;
      }
    }
    
    const sound = type === 'success' ? 'default' : 'default';
    
    // Use local notification instead of push notification
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: { type: 'wave', notificationType: type },
      },
      trigger: null, // Show immediately
    });
    console.log('Local notification scheduled successfully');
  } catch (error) {
    console.error('Error sending notification:', error);
  }
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    alignItems: "center", 
    justifyContent: "flex-start", 
    padding: 20,
    paddingTop: 60,
  },
  title: { 
    marginBottom: 10,
  },
  subtitle: {
    marginBottom: 30,
  },
  formContainer: {
    width: "100%",
    maxWidth: 300,
    marginBottom: 30,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    marginBottom: 15,
    fontSize: 16,
  },
  loginButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginTop: 10,
  },
  loginButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    marginBottom: 20,
  },
  logoutButton: {
    backgroundColor: "#ff4444",
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 5,
  },
  logoutText: {
    color: "white",
    fontWeight: "bold",
  },
  statusContainer: {
    padding: 15,
    borderRadius: 8,
    width: "100%",
    marginBottom: 20,
  },
  statusText: {
    fontSize: 14,
    marginBottom: 5,
  },
  sectionTitle: {
    fontSize: 18,
    marginTop: 20,
    marginBottom: 10,
    alignSelf: "flex-start",
  },
  friendItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    margin: 5,
    width: "100%",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  friendInfo: {
    flex: 1,
  },
  friendNameContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 4,
  },
  friendName: {
    fontSize: 16,
    fontWeight: "bold",
    marginRight: 8,
  },
  onlineIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  adminBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 8,
  },
  adminBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  friendDistance: {
    fontSize: 12,
    opacity: 0.7,
  },
  friendActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  compassButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  compassButtonText: {
    fontSize: 12,
    fontWeight: "500",
  },
  directionButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  directionButtonText: {
    fontSize: 12,
    fontWeight: "500",
  },
  hiButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 50,
  },
  hiButtonText: {
    fontSize: 14,
    fontWeight: "600",
  },
  // Compass styles
  compassContainer: {
    width: "100%",
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 20,
    alignItems: "center",
  },
  compassTitle: {
    fontSize: 16,
    fontWeight: "bold",
    marginBottom: 4,
  },
  compassDistance: {
    fontSize: 14,
    marginBottom: 10,
    opacity: 0.7,
  },
  compass: {
    borderWidth: 2,
    borderRadius: 60,
    position: "relative",
    marginBottom: 10,
  },
  northIndicator: {
    position: "absolute",
    top: 2,
    left: "50%",
    marginLeft: -3,
    width: 6,
    height: 12,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  friendIndicator: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  senderIndicator: {
    position: "absolute",
    top: 2,
    left: "50%",
    marginLeft: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  turnArrow: {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginTop: -15,
    marginLeft: -15,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.8,
  },
  turnArrowText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  centerDot: {
    position: "absolute",
    top: "50%",
    left: "50%",
    marginTop: -2,
    marginLeft: -2,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  compassLabel: {
    position: "absolute",
    fontSize: 12,
    fontWeight: "bold",
  },
  northLabel: {
    top: 2,
    left: "50%",
    marginLeft: -6,
  },
  eastLabel: {
    right: 2,
    top: "50%",
    marginTop: -6,
  },
  southLabel: {
    bottom: 2,
    left: "50%",
    marginLeft: -6,
  },
  westLabel: {
    left: 2,
    top: "50%",
    marginTop: -6,
  },
  compassInstruction: {
    fontSize: 12,
    textAlign: "center",
    opacity: 0.8,
  },
  turnIndicatorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    gap: 8,
  },
  turnIndicator: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  turnIndicatorText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  turnIndicatorLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  compassCloseButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  compassCloseButtonText: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  successNotificationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    margin: 10,
    borderRadius: 10,
    backgroundColor: 'white',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  successNotificationText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    color: 'black',
  },
  notificationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    margin: 10,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  notificationText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
  },
  dismissButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  dismissButtonText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#666',
  },
  statusBar: {
    padding: 8,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  singleIncomingNotificationContainer: {
    position: 'absolute',
    bottom: 100,
    left: 20,
    right: 20,
    backgroundColor: '#2E7D32', // Darker green color
    padding: 15,
    borderRadius: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  risingIncomingNotificationText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
  risingNotificationDismissButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  risingNotificationDismissText: {
    color: 'white',
    fontSize: 20,
    fontWeight: 'bold',
  },
});
