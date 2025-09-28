# Hi The App - Admin MVP v0.1

##  Project Overview
A React Native (Expo) MVP app with:
- **Login form** - Username/password authentication
- **Real user location** - Uses actual GPS coordinates
- One **admin user** (Yash) 
- 5 **friend accounts**
- Friends can **only see & wave at admin**
- Admin can **see all 5 friends**, wave at them, and get waves back
- Shows **directional compass arrow** guiding user to turn toward a friend

##  Login Credentials

### Admin
- **Username**: yash
- **Password**: adminpass

### Friends  
- **alice** / pass1
- **bob** / pass2  
- **charlie** / pass3
- **diana** / pass4
- **eva** / pass5

##  Running the App

### Development
```bash
npx expo start
```

Then:
- Press `a` for Android
- Press `i` for iOS  
- Press `w` for web
- Scan QR code with Expo Go app

### Building APK for Distribution

1. **Configure EAS Build**
```bash
eas build:configure
```

2. **Build APK**
```bash
# For local build (requires Android SDK)
eas build -p android --profile preview --local

# For cloud build (recommended)
eas build -p android --profile preview
```

3. **Share APK**
- Download the APK from the build link
- Share with friends via WhatsApp, email, etc.
- Friends need to enable "Install unknown apps" on Android

##  How It Works

1. **Login Form** - Enter username and password (no account list shown)
2. **Location Permission** - Grant location access for real GPS coordinates
3. **Real Location** - App uses your actual GPS location
4. **Wave at Friends** - Tap "Wave at [friend]" button
5. **Directional Guidance** - If not facing the right direction, get an alert with compass direction
6. **Success** - When facing within 20 of friend, wave succeeds and shows notification

##  Features

- **Login Form** - Clean username/password input
- **Real-time Compass** - Uses device magnetometer
- **Actual GPS Location** - Uses your real location (not hardcoded)
- **Directional Arrows** - Shows North, NE, East, SE, South, SW, West, NW
- **Distance Display** - Shows approximate distance to friends in km
- **Wave Notifications** - Success messages when waves are sent
- **Logout Function** - Easy logout button

##  Tech Stack

- **React Native** with Expo SDK 54
- **expo-location** for real GPS
- **expo-sensors** for magnetometer/compass
- **TypeScript** support
- **Expo Router** for navigation

##  Project Structure

```
hi-the-app/
 app/
    (tabs)/
        index.tsx    # Main app component (326 lines)
 assets/              # Images and fonts
 components/          # Reusable components  
 package.json         # Dependencies
```

##  Key Changes Made

1. **Login Form** - Replaced account list with username/password form
2. **Real Location** - Uses actual GPS coordinates instead of hardcoded locations
3. **Better UI** - Improved styling and user experience
4. **Location Status** - Shows current GPS coordinates
5. **Logout Button** - Easy way to switch users

##  Next Steps

1. Test on physical devices (compass needs real hardware)
2. Build and distribute APK to friends
3. Test wave functionality between users
4. Consider adding real-time location sharing between friends
5. Add push notifications for incoming waves
