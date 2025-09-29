import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useThemeColor } from '@/hooks/use-theme-color';
import * as Haptics from 'expo-haptics';
import * as Location from "expo-location";
import { Magnetometer } from "expo-sensors";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Animated, Button, Dimensions, FlatList, Platform, StyleSheet, TextInput, TouchableOpacity } from "react-native";
import { PanGestureHandler, State } from 'react-native-gesture-handler';
import io, { Socket } from 'socket.io-client';

// --- Type definitions ---
interface User {
  id: string;
  username: string;
  password?: string;
  isOnline?: boolean;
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
// For development, you can manually set your machine's IP address here
const DEV_SERVER_IP = '192.168.1.6'; // Replace with your actual IP address

// Enhanced server URL configuration with fallback
const getServerUrl = () => {
  if (Platform.OS === 'web') {
    // Try localhost first, then 127.0.0.1
    return 'http://localhost:3001';
  } else {
    // Use your machine's IP for mobile
    return `http://${DEV_SERVER_IP}:3001`;
  }
};

const SERVER_URL = getServerUrl();

// --- Hardcoded users (for login only) ---
const ADMIN: User = { id: "0", username: "yash", password: "adminpass" };
const FRIENDS: User[] = [
  { id: "1", username: "alice", password: "pass1" },
  { id: "2", username: "bob", password: "pass2" },
  { id: "3", username: "charlie", password: "pass3" },
  { id: "4", username: "diana", password: "pass4" },
  { id: "5", username: "eva", password: "pass5" },
];

const USERS = [ADMIN, ...FRIENDS];

// Mini Compass Component
function MiniCompass({ heading, friendBearing, friendName, distance, onClose }: MiniCompassProps) {
  const borderColor = useThemeColor({ light: '#ddd', dark: '#444' }, 'text');
  const backgroundColor = useThemeColor({ light: '#f8f9fa', dark: '#2a2a2a' }, 'background');
  const textColor = useThemeColor({}, 'text');
  const accentColor = useThemeColor({ light: '#007AFF', dark: '#0A84FF' }, 'tint');

  const compassSize = 120;
  const center = compassSize / 2;
  
  // Calculate the angle difference between current heading and friend direction
  const angleDiff = friendBearing - heading;
  
  // Friend position on compass (relative to current heading)
  const friendAngle = (angleDiff * Math.PI) / 180;
  const friendX = center + (center - 20) * Math.sin(friendAngle);
  const friendY = center - (center - 20) * Math.cos(friendAngle);

  return (
    <ThemedView style={[styles.compassContainer, { backgroundColor, borderColor }]}>
      {/* Close button */}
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
        
        {/* Friend indicator */}
        <ThemedView 
          style={[
            styles.friendIndicator, 
            { 
              left: friendX - 8, 
              top: friendY - 8,
              backgroundColor: accentColor 
            }
          ]} 
        />
        
        {/* Center dot */}
        <ThemedView style={[styles.centerDot, { backgroundColor: textColor }]} />
        
        {/* Direction labels */}
        <ThemedText style={[styles.compassLabel, styles.northLabel, { color: textColor }]}>N</ThemedText>
        <ThemedText style={[styles.compassLabel, styles.eastLabel, { color: textColor }]}>E</ThemedText>
        <ThemedText style={[styles.compassLabel, styles.southLabel, { color: textColor }]}>S</ThemedText>
        <ThemedText style={[styles.compassLabel, styles.westLabel, { color: textColor }]}>W</ThemedText>
      </ThemedView>
      
      <ThemedText style={[styles.compassInstruction, { color: textColor }]}>
        Turn {angleDiff > 0 ? 'right' : 'left'} {Math.abs(angleDiff).toFixed(0)}° to face {friendName}
      </ThemedText>
    </ThemedView>
  );
}

export default function HomeScreen() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [heading, setHeading] = useState<number>(0);
  const [location, setLocation] = useState<Location.LocationObjectCoords | null>(null);
  const [latestNotification, setLatestNotification] = useState<Notification | null>(null);
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [selectedFriend, setSelectedFriend] = useState<User | null>(null);
  const [friendLocations, setFriendLocations] = useState<Record<string, ServerLocation>>({});
  const [onlineUsers, setOnlineUsers] = useState<User[]>([]);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const translateX = useRef(new Animated.Value(0)).current;
  const screenWidth = Dimensions.get('window').width;

  // Theme colors - all hooks must be called at the top level
  const backgroundColor = useThemeColor({}, 'background');
  const textColor = useThemeColor({}, 'text');
  const borderColor = useThemeColor({ light: '#ddd', dark: '#444' }, 'text');
  const cardBackgroundColor = useThemeColor({ light: '#f5f5f5', dark: '#2a2a2a' }, 'background');
  const notificationBackgroundColor = useThemeColor({ light: '#e8f5e8', dark: '#1a3d1a' }, 'background');
  const placeholderTextColor = useThemeColor({ light: '#666', dark: '#999' }, 'text');
  const accentColor = useThemeColor({ light: '#007AFF', dark: '#0A84FF' }, 'tint');

  // --- Socket.io setup ---
  useEffect(() => {
    console.log('Attempting to connect to server:', SERVER_URL);
    
    // Initialize socket connection with more robust configuration
    socketRef.current = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      timeout: 20000,
      forceNew: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 5,
      maxReconnectionAttempts: 5
    });

    socketRef.current.on('connect', () => {
      console.log('✅ Connected to server successfully');
      setIsConnected(true);
      setConnectionError(null);
    });

    socketRef.current.on('disconnect', (reason) => {
      console.log('❌ Disconnected from server:', reason);
      setIsConnected(false);
      setConnectionError(`Disconnected: ${reason}`);
    });

    socketRef.current.on('connect_error', (error) => {
      console.error('❌ Connection error:', error);
      setIsConnected(false);
      setConnectionError(`Connection failed: ${error.message}`);
    });

    socketRef.current.on('reconnect', (attemptNumber) => {
      console.log('🔄 Reconnected to server after', attemptNumber, 'attempts');
      setIsConnected(true);
      setConnectionError(null);
    });

    socketRef.current.on('reconnect_error', (error) => {
      console.error('🔄 Reconnection failed:', error);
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

    socketRef.current.on('waveSuccess', (data: { fromUserId: string, toUserId: string, fromUsername: string, message: string, distance: number }) => {
      setLatestNotification({
        id: Date.now().toString(),
        msg: `${data.fromUserId === currentUser?.id ? 'You' : data.fromUsername} ${data.message}`,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        distance: data.distance
      });
      
      // Reset animation position
      translateX.setValue(0);
      
      // Unique haptic notification pattern for wave
      if (Platform.OS !== 'web') {
        // Create a wave-like haptic pattern: light impact, pause, medium impact, pause, light impact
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
  }, []);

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

  // --- Location subscription ---
  useEffect(() => {
    (async () => {
      try {
        let coords: Location.LocationObjectCoords;
        
        if (Platform.OS === 'web') {
          // Use web geolocation API
          coords = await getWebLocation();
        } else {
          // Use Expo Location for mobile
          let { status } = await Location.requestForegroundPermissionsAsync();
          if (status !== "granted") {
            Alert.alert("Permission Required", "Location permission is needed for the compass feature.");
            return;
          }
          let loc = await Location.getCurrentPositionAsync({});
          coords = loc.coords;
        }
        
        setLocation(coords);
        
        // Send location to server if user is logged in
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
        
      } catch (error) {
        Alert.alert("Location Error", "Could not get your current location. Please enable location services.");
      }
    })();
  }, [currentUser, isConnected]);

  // Send location updates periodically
  useEffect(() => {
    if (!currentUser || !location || !socketRef.current || !isConnected) return;

    const interval = setInterval(() => {
      socketRef.current?.emit('locationUpdate', {
        userId: currentUser.id,
        location: {
          latitude: location.latitude,
          longitude: location.longitude,
          altitude: location.altitude,
          accuracy: location.accuracy,
          heading: location.heading,
          speed: location.speed,
        }
      });
    }, 5000); // Update every 5 seconds

    return () => clearInterval(interval);
  }, [currentUser, location, isConnected]);

  // --- Compass subscription ---
  useEffect(() => {
    // Check if we're on web platform
    if (Platform.OS === 'web') {
      // For web, we'll simulate a compass that changes direction periodically
      // In a real app, you might want to use device orientation API or other web APIs
      const interval = setInterval(() => {
        // Simulate compass movement for demo purposes
        setHeading(prev => (prev + 1) % 360);
      }, 1000);
      
      return () => clearInterval(interval);
    } else {
      // Use real magnetometer on mobile devices
      Magnetometer.setUpdateInterval(1000);
      const sub = Magnetometer.addListener((data) => {
        let angle = Math.atan2(data.y, data.x) * (180 / Math.PI);
        if (angle < 0) angle += 360;
        setHeading(angle);
      });
      return () => sub && sub.remove();
    }
  }, []);

  // --- Helpers ---
  // Enhanced login function with better error handling
  async function handleLogin() {
    const { username, password } = loginForm;
    if (!username || !password) {
      Alert.alert("Error", "Please enter both username and password");
      return;
    }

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
        setCurrentUser(data.user);
        setLoginForm({ username: "", password: "" });
        
        // Load friend locations from server
        loadFriendLocations();
        
        // Load notifications
        loadNotifications(data.user.id);
      } else {
        Alert.alert("Error", data.message || "Invalid username or password");
      }
    } catch (error) {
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
    
    setCurrentUser(null);
    setLatestNotification(null);
    setSelectedFriend(null);
    setFriendLocations({});
    setOnlineUsers([]);
  }

  async function loadFriendLocations() {
    try {
      const response = await fetch(`${SERVER_URL}/api/locations`);
      const data = await response.json();
      
      if (data.success) {
        setFriendLocations(data.locations);
      }
    } catch (error) {
      console.error('Load locations error:', error);
    }
  }

  async function loadNotifications(userId: string) {
    try {
      const response = await fetch(`${SERVER_URL}/api/notifications/${userId}`);
      const data = await response.json();
      
      if (data.success) {
        const formattedNotifications = data.notifications.map((notif: any) => ({
          id: notif.id,
          msg: `${notif.fromUsername} ${notif.message}`,
          fromUserId: notif.fromUserId,
          toUserId: notif.toUserId,
          distance: notif.distance
        }));
        setLatestNotification(formattedNotifications[0] || null);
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

  // --- Wave logic ---
  function waveAt(friend: User) {
    if (!location) {
      Alert.alert("Location Required", "Please wait for location to be detected.");
      return;
    }

    if (!currentUser || !socketRef.current || !isConnected) {
      Alert.alert("Connection Error", "Not connected to server.");
      return;
    }

    // Send wave request to server
    socketRef.current.emit('wave', {
      fromUserId: currentUser.id,
      toUserId: friend.id,
      heading: heading
    });
  }

  // Get friend location and bearing for compass
  function getFriendLocation(friend: User): FriendLocation | null {
    const friendLocation = friendLocations[friend.id];
    if (!friendLocation || !location) return null;

    const dist = distanceKm(location.latitude, location.longitude, friendLocation.latitude, friendLocation.longitude);
    const brng = bearing(location.latitude, location.longitude, friendLocation.latitude, friendLocation.longitude);
    
    return { distance: dist, bearing: brng };
  }

  // --- UI ---
  if (!currentUser) {
    return (
      <ThemedView style={[styles.container, { backgroundColor }]}>
        <ThemedText type="title" style={styles.title}>Hi The App</ThemedText>
        <ThemedText type="subtitle" style={styles.subtitle}>Login to start waving!</ThemedText>
        
        {/* Connection status */}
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

        {/* Removed demo passwords help container */}
      </ThemedView>
    );
  }

  const isAdmin = currentUser.id === ADMIN.id;
  const friendsList = isAdmin ? FRIENDS : [ADMIN];

  // Handle swipe gesture
  const onGestureEvent = Animated.event(
    [{ nativeEvent: { translationX: translateX } }],
    { useNativeDriver: true }
  );

  const onHandlerStateChange = (event: any) => {
    if (event.nativeEvent.state === State.END) {
      const { translationX, velocityX } = event.nativeEvent;
      
      // If swiped more than 100px or with high velocity, dismiss notification
      if (translationX > 100 || velocityX > 500) {
        Animated.timing(translateX, {
          toValue: screenWidth,
          duration: 200,
          useNativeDriver: true,
        }).start(() => {
          setLatestNotification(null);
          translateX.setValue(0);
        });
      } else {
        // Snap back to original position
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      }
    }
  };

  return (
    <ThemedView style={[styles.container, { backgroundColor }]}>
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
        <ThemedText style={styles.statusText}>Heading: {heading.toFixed(0)}°</ThemedText>
        <ThemedText style={styles.statusText}>
          Location: {location ? `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}` : "Loading..."}
        </ThemedText>
        <ThemedText style={styles.statusText}>Online Users: {onlineUsers.length}</ThemedText>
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
                </ThemedView>
                {friendLocation && (
                  <ThemedText style={[styles.friendDistance, { color: textColor }]}>
                    {friendLocation.distance.toFixed(1)} km • {directionArrow(friendLocation.bearing)}
                  </ThemedText>
                )}
              </ThemedView>
              <ThemedView style={styles.friendActions}>
                <TouchableOpacity 
                  style={[styles.compassButton, { borderColor }]}
                  onPress={() => setSelectedFriend(selectedFriend?.id === item.id ? null : item)}
                  disabled={!friendLocation}
                >
                  <ThemedText style={[styles.compassButtonText, { color: textColor }]}>
                    {selectedFriend?.id === item.id ? 'Hide' : 'Show'} Compass
                  </ThemedText>
                </TouchableOpacity>
                <Button 
                  title="Wave" 
                  onPress={() => waveAt(item)} 
                  disabled={!friendLocation || !isConnected}
                />
              </ThemedView>
            </ThemedView>
          );
        }}
      />

      {latestNotification && (
        <PanGestureHandler
          onGestureEvent={onGestureEvent}
          onHandlerStateChange={onHandlerStateChange}
        >
          <Animated.View
            style={[
              styles.notificationContainer,
              { backgroundColor: notificationBackgroundColor },
              { transform: [{ translateX }] }
            ]}
          >
            <ThemedText style={styles.notificationText}>
              {latestNotification.msg}
            </ThemedText>
            <TouchableOpacity
              style={styles.dismissButton}
              onPress={() => {
                Animated.timing(translateX, {
                  toValue: screenWidth,
                  duration: 200,
                  useNativeDriver: true,
                }).start(() => {
                  setLatestNotification(null);
                  translateX.setValue(0);
                });
              }}
            >
              <ThemedText style={styles.dismissButtonText}>×</ThemedText>
            </TouchableOpacity>
          </Animated.View>
        </PanGestureHandler>
      )}
    </ThemedView>
  );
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
  helpContainer: {
    padding: 15,
    borderRadius: 8,
    width: "100%",
    maxWidth: 300,
  },
  helpTitle: {
    marginBottom: 8,
  },
  helpText: {
    fontSize: 12,
    marginBottom: 4,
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
  notification: {
    padding: 10,
    borderRadius: 5,
    marginBottom: 5,
    fontSize: 14,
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
});
