import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundFetch from 'expo-background-fetch';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { AppState } from 'react-native';
import { inactivityTracker } from './inactivityTracker';
import { orientationTracker } from './orientationTracker';

const BACKGROUND_LOCATION_TASK = 'background-location';
const BACKGROUND_FETCH_TASK = 'background-fetch';
const USER_DATA_KEY = 'hiapp_user_data';

// Server configuration
const SERVER_URL = 'http://192.168.1.6:3001'; // Update this to match your server

interface LocationTaskData {
  locations: Location.LocationObject[];
}

interface BackgroundFetchResult {
  backgroundFetchResult: BackgroundFetch.BackgroundFetchResult;
}

interface StoredUserData {
  userId: string;
  username: string;
  isAdmin: boolean;
}

// Background location task
TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }: { data: any; error: TaskManager.TaskManagerError | null }) => {
  if (error) {
    console.error('Background location task error:', error);
    return;
  }

  if (data) {
    const { locations } = data as LocationTaskData;
    const location = locations[0];
    
    if (location) {
      console.log('Background location update:', location.coords);
      
      try {
        // Get stored user data
        const userData = await getStoredUserData();
        if (!userData) {
          console.log('No user data found for background location update');
          return;
        }

        // Send location update to server
        await sendLocationToServer(userData.userId, location.coords);
        
        // Check for nearby users and send notifications
        await checkNearbyUsersAndNotify(userData.userId, location.coords);
        
      } catch (error) {
        console.error('Error in background location task:', error);
      }
    }
  }
});

// Background fetch task for checking notifications when app is inactive
TaskManager.defineTask(BACKGROUND_FETCH_TASK, async (): Promise<BackgroundFetchResult> => {
  try {
    console.log('Background fetch task executed');
    
    const userData = await getStoredUserData();
    if (!userData) {
      console.log('No user data found in background fetch');
      return { backgroundFetchResult: BackgroundFetch.BackgroundFetchResult.NoData };
    }

    // Get current location with timeout
    let location;
    try {
      location = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 30000, // 30 seconds timeout
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Location timeout')), 30000)
        )
      ]) as Location.LocationObject;
    } catch (locationError) {
      console.error('Failed to get location in background fetch:', locationError);
      // Even if location fails, we can still check for notifications with last known location
      return { backgroundFetchResult: BackgroundFetch.BackgroundFetchResult.NewData };
    }

    // Send location update
    try {
      await sendLocationToServer(userData.userId, location.coords);
      console.log('Location sent to server in background fetch');
    } catch (serverError) {
      console.error('Failed to send location to server:', serverError);
    }
    
    // Check for notifications
    try {
      await checkNearbyUsersAndNotify(userData.userId, location.coords);
      console.log('Nearby users checked in background fetch');
    } catch (notificationError) {
      console.error('Failed to check nearby users:', notificationError);
    }
    
    return { backgroundFetchResult: BackgroundFetch.BackgroundFetchResult.NewData };
  } catch (error) {
    console.error('Background fetch error:', error);
    return { backgroundFetchResult: BackgroundFetch.BackgroundFetchResult.Failed };
  }
});

// Helper function to get stored user data
async function getStoredUserData(): Promise<StoredUserData | null> {
  try {
    const userData = await AsyncStorage.getItem(USER_DATA_KEY);
    return userData ? JSON.parse(userData) : null;
  } catch (error) {
    console.error('Error getting stored user data:', error);
    return null;
  }
}

// Helper function to store user data
export async function storeUserData(userData: StoredUserData) {
  try {
    await AsyncStorage.setItem(USER_DATA_KEY, JSON.stringify(userData));
  } catch (error) {
    console.error('Error storing user data:', error);
  }
}

// Helper function to clear stored user data
export async function clearStoredUserData() {
  try {
    await AsyncStorage.removeItem(USER_DATA_KEY);
  } catch (error) {
    console.error('Error clearing stored user data:', error);
  }
}

// Helper function to send location to server
async function sendLocationToServer(userId: string, coords: Location.LocationObjectCoords) {
  try {
    const response = await fetch(`${SERVER_URL}/api/locations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        userId,
        location: {
          latitude: coords.latitude,
          longitude: coords.longitude,
          altitude: coords.altitude,
          accuracy: coords.accuracy,
          heading: coords.heading,
          speed: coords.speed,
        }
      }),
    });
    
    if (!response.ok) {
      console.error('Failed to send location to server:', response.status);
    } else {
      console.log('Location sent to server successfully');
    }
  } catch (error) {
    console.error('Error sending location to server:', error);
  }
}

// Helper function to check for nearby users and send notifications
async function checkNearbyUsersAndNotify(userId: string, coords: Location.LocationObjectCoords) {
  try {
    const response = await fetch(`${SERVER_URL}/api/users/nearby?userId=${userId}&lat=${coords.latitude}&lng=${coords.longitude}&radius=1000`);
    
    if (response.ok) {
      const data = await response.json();
      const nearbyUsers = data.nearbyUsers || [];
      
      // Check if user is inactive
      const isInactive = !inactivityTracker.isUserActive();
      const inactiveTime = inactivityTracker.getInactiveTime();
      
      // Get orientation data for context
      const orientation = orientationTracker.getCurrentOrientation();
      const isDeviceMoving = orientationTracker.isDeviceMoving();
      
      for (const user of nearbyUsers) {
        if (user.id !== userId && user.distance <= 100) {
          // Enhanced notification based on user activity and device state
          let notificationTitle = `${user.username} is nearby!`;
          let notificationBody = `${user.username} is ${user.distance.toFixed(0)}m away from you`;
          
          // Add context based on user activity and device state
          if (isInactive && inactiveTime > 10 * 60 * 1000) { // Inactive for more than 10 minutes
            notificationTitle = `👋 ${user.username} is nearby while you're away!`;
            notificationBody = `You've been inactive for ${Math.round(inactiveTime / (60 * 1000))} minutes. ${user.username} is ${user.distance.toFixed(0)}m away.`;
          } else if (isDeviceMoving) {
            notificationTitle = `🚶 ${user.username} is nearby while you're moving!`;
            notificationBody = `${user.username} is ${user.distance.toFixed(0)}m away. You might be walking in the same direction!`;
          }
          
          // Send enhanced notification
          await Notifications.scheduleNotificationAsync({
            content: {
              title: notificationTitle,
              body: notificationBody,
              sound: 'default',
              priority: Notifications.AndroidNotificationPriority.HIGH,
              data: { 
                type: 'proximity',
                userId: user.id,
                distance: user.distance,
                isInactive,
                inactiveTime,
                isDeviceMoving,
                orientation: {
                  alpha: orientation.alpha,
                  beta: orientation.beta,
                  gamma: orientation.gamma
                }
              },
            },
            trigger: null,
          });
          console.log(`Enhanced proximity notification sent for ${user.username} at ${user.distance.toFixed(0)}m (inactive: ${isInactive}, moving: ${isDeviceMoving})`);
        }
      }
    }
  } catch (error) {
    console.error('Error checking nearby users:', error);
  }
}

// Function to start background location tracking
export async function startBackgroundLocationTracking() {
  try {
    // Check if app is in foreground - foreground service can only be started when app is active
    const appState = AppState.currentState;
    if (appState !== 'active') {
      console.log('App is not in foreground, cannot start foreground service. Current state:', appState);
      console.log('Falling back to background fetch for location updates');
      // Instead of failing, we'll rely on background fetch for location updates
      return await startBackgroundFetch();
    }

    // Request background location permissions
    const { status: foregroundStatus } = await Location.requestForegroundPermissionsAsync();
    if (foregroundStatus !== 'granted') {
      console.log('Foreground location permission not granted');
      return false;
    }

    const { status: backgroundStatus } = await Location.requestBackgroundPermissionsAsync();
    if (backgroundStatus !== 'granted') {
      console.log('Background location permission not granted');
      return false;
    }

    // Check if task is already registered
    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (!isTaskRegistered) {
      try {
        await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 60000, // Update every minute
          distanceInterval: 50, // Update every 50 meters
          deferredUpdatesInterval: 60000,
          foregroundService: {
            notificationTitle: 'Hi The App is tracking your location',
            notificationBody: 'This allows you to receive notifications when friends are nearby',
            notificationColor: '#ffffff',
          },
        });
        console.log('Background location tracking started');
      } catch (locationError: any) {
        console.error('Failed to start location updates:', locationError);
        // If foreground service fails, fall back to background fetch
        console.log('Falling back to background fetch for location updates');
        return await startBackgroundFetch();
      }
    }

    return true;
  } catch (error) {
    console.error('Error starting background location tracking:', error);
    // Fall back to background fetch
    try {
      return await startBackgroundFetch();
    } catch (fetchError) {
      console.error('Background fetch also failed:', fetchError);
      return false;
    }
  }
}

// Function to stop background location tracking
export async function stopBackgroundLocationTracking() {
  try {
    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (isTaskRegistered) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
      console.log('Background location tracking stopped');
    }
  } catch (error) {
    console.error('Error stopping background location tracking:', error);
  }
}

// Function to start background fetch
export async function startBackgroundFetch() {
  try {
    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_FETCH_TASK);
    if (!isTaskRegistered) {
      await BackgroundFetch.registerTaskAsync(BACKGROUND_FETCH_TASK, {
        minimumInterval: 15 * 60 * 1000, // 15 minutes
        stopOnTerminate: false,
        startOnBoot: true,
      });
      console.log('Background fetch started');
    }
    
    return true;
  } catch (error) {
    console.error('Error starting background fetch:', error);
    return false;
  }
}

// Function to stop background fetch
export async function stopBackgroundFetch() {
  try {
    const isTaskRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_FETCH_TASK);
    if (isTaskRegistered) {
      await BackgroundFetch.unregisterTaskAsync(BACKGROUND_FETCH_TASK);
      console.log('Background fetch stopped');
    }
  } catch (error) {
    console.error('Error stopping background fetch:', error);
  }
}

// Function to initialize all tracking systems
export async function initializeAllTracking() {
  try {
    console.log('Initializing all tracking systems...');
    
    // Start inactivity tracking
    inactivityTracker.startTracking();
    
    // Start orientation tracking
    const orientationStarted = await orientationTracker.startTracking();
    if (!orientationStarted) {
      console.log('Orientation tracking not available, continuing without it');
    }
    
    // Set up inactivity listener for enhanced notifications
    inactivityTracker.addListener((isActive, inactiveTime) => {
      console.log(`User activity changed: ${isActive ? 'Active' : 'Inactive'} (${inactiveTime}ms inactive)`);
      
      // If user becomes inactive for a long time, we might want to adjust notification frequency
      if (!isActive && inactiveTime > 30 * 60 * 1000) { // 30 minutes
        console.log('User has been inactive for 30+ minutes - adjusting notification strategy');
      }
    });
    
    console.log('All tracking systems initialized');
    return true;
  } catch (error) {
    console.error('Error initializing tracking systems:', error);
    return false;
  }
}

// Function to stop all tracking systems
export async function stopAllTracking() {
  try {
    console.log('Stopping all tracking systems...');
    
    inactivityTracker.stopTracking();
    orientationTracker.stopTracking();
    
    console.log('All tracking systems stopped');
    return true;
  } catch (error) {
    console.error('Error stopping tracking systems:', error);
    return false;
  }
}

// Function to get current tracking status
export function getTrackingStatus() {
  return {
    inactivity: {
      isActive: inactivityTracker.isUserActive(),
      inactiveTime: inactivityTracker.getInactiveTime(),
      totalInactiveTime: inactivityTracker.getTotalInactiveTime(),
    },
    orientation: {
      isTracking: orientationTracker.isTrackingActive(),
      isMoving: orientationTracker.isDeviceMoving(),
      movementIntensity: orientationTracker.getMovementIntensity(),
      currentOrientation: orientationTracker.getCurrentOrientation(),
    }
  };
}

// Function to record user activity (call this when user interacts with the app)
export function recordUserActivity() {
  inactivityTracker.recordActivity();
}

// Function to handle app becoming active - start background tracking if needed
export async function handleAppBecameActive() {
  try {
    console.log('App became active - checking if background tracking should be started');
    
    const userData = await getStoredUserData();
    if (!userData) {
      console.log('No user data found, skipping background tracking setup');
      return false;
    }

    // Double-check that app is actually active before starting foreground service
    const currentAppState = AppState.currentState;
    if (currentAppState !== 'active') {
      console.log('App state is not active, cannot start foreground service. Current state:', currentAppState);
      return false;
    }

    // Check if we need to start background location tracking
    const isLocationTaskRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_LOCATION_TASK);
    if (!isLocationTaskRegistered) {
      console.log('Starting background location tracking as app became active');
      return await startBackgroundLocationTracking();
    }

    return true;
  } catch (error) {
    console.error('Error handling app becoming active:', error);
    return false;
  }
}

export { BACKGROUND_FETCH_TASK, BACKGROUND_LOCATION_TASK };

