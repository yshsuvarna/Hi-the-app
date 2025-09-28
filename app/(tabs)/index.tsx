import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useThemeColor } from '@/hooks/use-theme-color';
import * as Location from "expo-location";
import { Magnetometer } from "expo-sensors";
import React, { useEffect, useState } from "react";
import { Alert, Button, FlatList, Platform, StyleSheet, TextInput, TouchableOpacity } from "react-native";

// --- Hardcoded users (without locations) ---
const ADMIN = { id: "0", username: "yash", password: "adminpass" };
const FRIENDS = [
  { id: "1", username: "alice", password: "pass1" },
  { id: "2", username: "bob", password: "pass2" },
  { id: "3", username: "charlie", password: "pass3" },
  { id: "4", username: "diana", password: "pass4" },
  { id: "5", username: "eva", password: "pass5" },
];

const USERS = [ADMIN, ...FRIENDS];

export default function HomeScreen() {
  const [currentUser, setCurrentUser] = useState(null);
  const [heading, setHeading] = useState(0);
  const [location, setLocation] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [isLoading, setIsLoading] = useState(false);

  // Theme colors - all hooks must be called at the top level
  const backgroundColor = useThemeColor({}, 'background');
  const textColor = useThemeColor({}, 'text');
  const borderColor = useThemeColor({ light: '#ddd', dark: '#444' }, 'text');
  const cardBackgroundColor = useThemeColor({ light: '#f5f5f5', dark: '#2a2a2a' }, 'background');
  const notificationBackgroundColor = useThemeColor({ light: '#e8f5e8', dark: '#1a3d1a' }, 'background');
  const placeholderTextColor = useThemeColor({ light: '#666', dark: '#999' }, 'text');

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

  // --- Location subscription ---
  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Required", "Location permission is needed for the compass feature.");
        return;
      }
      try {
        let loc = await Location.getCurrentPositionAsync({});
        setLocation(loc.coords);
      } catch (error) {
        Alert.alert("Location Error", "Could not get your current location.");
      }
    })();
  }, []);

  // --- Helpers ---
  function handleLogin() {
    const { username, password } = loginForm;
    if (!username || !password) {
      Alert.alert("Error", "Please enter both username and password");
      return;
    }

    const user = USERS.find((u) => u.username === username && u.password === password);
    if (user) {
      setCurrentUser(user);
      setLoginForm({ username: "", password: "" });
    } else {
      Alert.alert("Error", "Invalid username or password");
    }
  }

  function logout() {
    setCurrentUser(null);
    setNotifications([]);
  }

  function distanceKm(lat1, lon1, lat2, lon2) {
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

  function bearing(lat1, lon1, lat2, lon2) {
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

  function directionArrow(angle) {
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
  function waveAt(friend) {
    if (!location) {
      Alert.alert("Location Required", "Please wait for location to be detected.");
      return;
    }

    // For demo purposes, we'll simulate friend locations
    // In a real app, friends would share their actual locations
    const friendLocations = {
      "yash": { lat: 19.076, lon: 72.877 }, // Mumbai
      "alice": { lat: 28.6139, lon: 77.209 }, // Delhi
      "bob": { lat: 51.5074, lon: -0.1278 }, // London
      "charlie": { lat: 40.7128, lon: -74.006 }, // NY
      "diana": { lat: 34.0522, lon: -118.2437 }, // LA
      "eva": { lat: 35.6895, lon: 139.6917 }, // Tokyo
    };

    const friendLocation = friendLocations[friend.username];
    if (!friendLocation) {
      Alert.alert("Error", "Friend location not available");
      return;
    }

    const dist = distanceKm(location.latitude, location.longitude, friendLocation.lat, friendLocation.lon);
    const brng = bearing(location.latitude, location.longitude, friendLocation.lat, friendLocation.lon);

    const diff = Math.abs(heading - brng);
    if (diff < 20) {
      setNotifications((prev) => [
        ...prev,
        {
          msg: ` ${currentUser.username} waved at ${friend.username} (~${dist.toFixed(1)} km away)!`,
        },
      ]);
    } else {
      Alert.alert("Turn Direction", `Turn towards ${friend.username}: ${directionArrow(brng)}`);
    }
  }

  // --- UI ---
  if (!currentUser) {
    return (
      <ThemedView style={[styles.container, { backgroundColor }]}>
        <ThemedText type="title" style={styles.title}>Hi The App</ThemedText>
        <ThemedText type="subtitle" style={styles.subtitle}>Login to start waving!</ThemedText>
        
        <ThemedView style={styles.formContainer}>
          <TextInput
            style={[styles.input, { borderColor, color: textColor }]}
            placeholder="Username"
            placeholderTextColor={placeholderTextColor}
            value={loginForm.username}
            onChangeText={(text) => setLoginForm({ ...loginForm, username: text })}
            autoCapitalize="none"
          />
          <TextInput
            style={[styles.input, { borderColor, color: textColor }]}
            placeholder="Password"
            placeholderTextColor={placeholderTextColor}
            value={loginForm.password}
            onChangeText={(text) => setLoginForm({ ...loginForm, password: text })}
            secureTextEntry
          />
          <Button title="Login" onPress={handleLogin} />
        </ThemedView>

        <ThemedView style={[styles.helpContainer, { backgroundColor: cardBackgroundColor }]}>
          <ThemedText type="defaultSemiBold" style={styles.helpTitle}>Demo Accounts:</ThemedText>
          <ThemedText style={styles.helpText}>Admin: yash / adminpass</ThemedText>
          <ThemedText style={styles.helpText}>Friends: alice/pass1, bob/pass2, charlie/pass3, diana/pass4, eva/pass5</ThemedText>
        </ThemedView>
      </ThemedView>
    );
  }

  const isAdmin = currentUser.id === ADMIN.id;
  const friendsList = isAdmin ? FRIENDS : [ADMIN];

  return (
    <ThemedView style={[styles.container, { backgroundColor }]}>
      <ThemedView style={styles.header}>
        <ThemedText type="title" style={styles.title}>Hi, {currentUser.username}!</ThemedText>
        <TouchableOpacity style={styles.logoutButton} onPress={logout}>
          <ThemedText style={styles.logoutText}>Logout</ThemedText>
        </TouchableOpacity>
      </ThemedView>

      <ThemedView style={[styles.statusContainer, { backgroundColor: cardBackgroundColor }]}>
        <ThemedText style={styles.statusText}>Heading: {heading.toFixed(0)}</ThemedText>
        <ThemedText style={styles.statusText}>
          Location: {location ? `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}` : "Loading..."}
        </ThemedText>
      </ThemedView>

      <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>Friends</ThemedText>
      <FlatList
        data={friendsList}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ThemedView style={styles.friendItem}>
            <Button title={`Wave at ${item.username}`} onPress={() => waveAt(item)} />
          </ThemedView>
        )}
      />

      {notifications.length > 0 && (
        <>
          <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>Notifications</ThemedText>
          {notifications.map((n, i) => (
            <ThemedText key={i} style={[styles.notification, { backgroundColor: notificationBackgroundColor }]}>{n.msg}</ThemedText>
          ))}
        </>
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
    margin: 5,
    width: "100%",
  },
  notification: {
    padding: 10,
    borderRadius: 5,
    marginBottom: 5,
    fontSize: 14,
  },
});
