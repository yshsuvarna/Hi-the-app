import React, { useState, useEffect } from "react";
import { View, Text, TextInput, Button, FlatList, StyleSheet, Alert, TouchableOpacity } from "react-native";
import * as Location from "expo-location";
import { Magnetometer } from "expo-sensors";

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

  // --- Compass subscription ---
  useEffect(() => {
    Magnetometer.setUpdateInterval(1000);
    const sub = Magnetometer.addListener((data) => {
      let angle = Math.atan2(data.y, data.x) * (180 / Math.PI);
      if (angle < 0) angle += 360;
      setHeading(angle);
    });
    return () => sub && sub.remove();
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
      <View style={styles.container}>
        <Text style={styles.title}>Hi The App</Text>
        <Text style={styles.subtitle}>Login to start waving!</Text>
        
        <View style={styles.formContainer}>
          <TextInput
            style={styles.input}
            placeholder="Username"
            value={loginForm.username}
            onChangeText={(text) => setLoginForm({ ...loginForm, username: text })}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            value={loginForm.password}
            onChangeText={(text) => setLoginForm({ ...loginForm, password: text })}
            secureTextEntry
          />
          <Button title="Login" onPress={handleLogin} />
        </View>

        <View style={styles.helpContainer}>
          <Text style={styles.helpTitle}>Demo Accounts:</Text>
          <Text style={styles.helpText}>Admin: yash / adminpass</Text>
          <Text style={styles.helpText}>Friends: alice/pass1, bob/pass2, charlie/pass3, diana/pass4, eva/pass5</Text>
        </View>
      </View>
    );
  }

  const isAdmin = currentUser.id === ADMIN.id;
  const friendsList = isAdmin ? FRIENDS : [ADMIN];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Hi, {currentUser.username}!</Text>
        <TouchableOpacity style={styles.logoutButton} onPress={logout}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.statusContainer}>
        <Text style={styles.statusText}>Heading: {heading.toFixed(0)}</Text>
        <Text style={styles.statusText}>
          Location: {location ? `${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}` : "Loading..."}
        </Text>
      </View>

      <Text style={styles.sectionTitle}>Friends</Text>
      <FlatList
        data={friendsList}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.friendItem}>
            <Button title={`Wave at ${item.username}`} onPress={() => waveAt(item)} />
          </View>
        )}
      />

      {notifications.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>Notifications</Text>
          {notifications.map((n, i) => (
            <Text key={i} style={styles.notification}>{n.msg}</Text>
          ))}
        </>
      )}
    </View>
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
    fontSize: 24, 
    fontWeight: "bold", 
    marginBottom: 10,
    color: "#333",
  },
  subtitle: {
    fontSize: 16,
    color: "#666",
    marginBottom: 30,
  },
  formContainer: {
    width: "100%",
    maxWidth: 300,
    marginBottom: 30,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 8,
    padding: 12,
    marginBottom: 15,
    fontSize: 16,
  },
  helpContainer: {
    backgroundColor: "#f5f5f5",
    padding: 15,
    borderRadius: 8,
    width: "100%",
    maxWidth: 300,
  },
  helpTitle: {
    fontWeight: "bold",
    marginBottom: 8,
    color: "#333",
  },
  helpText: {
    fontSize: 12,
    color: "#666",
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
    backgroundColor: "#f0f0f0",
    padding: 15,
    borderRadius: 8,
    width: "100%",
    marginBottom: 20,
  },
  statusText: {
    fontSize: 14,
    color: "#333",
    marginBottom: 5,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    marginTop: 20,
    marginBottom: 10,
    alignSelf: "flex-start",
    color: "#333",
  },
  friendItem: {
    margin: 5,
    width: "100%",
  },
  notification: {
    backgroundColor: "#e8f5e8",
    padding: 10,
    borderRadius: 5,
    marginBottom: 5,
    fontSize: 14,
    color: "#333",
  },
});
