# Hi The App - Real-time Location Sharing

A React Native app with real-time location sharing and compass-based friend finding using Socket.io and SQLite.

## Features

- **Real-time Location Sharing**: Users share their actual GPS locations with friends
- **Live Compass Navigation**: Visual compass showing direction and distance to friends
- **Wave System**: Wave at friends when facing their direction
- **Online Status**: See which friends are currently online
- **Cross-platform**: Works on iOS, Android, and Web
- **Real-time Updates**: Instant location updates via WebSocket

## Architecture

### Frontend (React Native + Expo)
- **Location Services**: Uses Expo Location for GPS on mobile, Web Geolocation API for web
- **Compass**: Real magnetometer on mobile, simulated on web
- **Real-time Communication**: Socket.io client for live updates
- **TypeScript**: Full type safety

### Backend (Node.js + Express + Socket.io)
- **Database**: SQLite for user data, locations, and notifications
- **Real-time**: Socket.io for live location updates and wave notifications
- **REST API**: Express endpoints for authentication and data retrieval
- **TypeScript**: Full type safety on server

## Setup Instructions

### 1. Start the Server

```bash
cd server
npm install
npm run build
npm run dev
```

The server will start on `http://localhost:3001`

### 2. Start the React Native App

```bash
npm install
npm run web    # For web version
npm run ios    # For iOS
npm run android # For Android
```

### 3. Login and Test

Use these demo accounts:
- **Admin**: `yash` / `adminpass`
- **Friends**: `alice/pass1`, `bob/pass2`, `charlie/pass3`, `diana/pass4`, `eva/pass5`

## How It Works

### Real-time Location Sharing

1. **Location Detection**: App automatically detects your GPS location
2. **Server Sync**: Location is sent to server every 5 seconds
3. **Live Updates**: Other users receive your location updates instantly
4. **Privacy**: Only logged-in friends can see your location

### Compass Navigation

1. **Friend Selection**: Tap "Show Compass" next to any friend
2. **Visual Direction**: Compass shows exact direction to friend
3. **Distance Display**: Shows distance in kilometers
4. **Turn Instructions**: Tells you which way to turn to face friend

### Wave System

1. **Face Friend**: Use compass to face your friend's direction
2. **Wave**: Tap "Wave" button when facing the right direction
3. **Success**: If within 20° of correct direction, wave succeeds
4. **Notifications**: Both users get notified of successful waves

### Online Status

- **Green Dot**: Friend is online and sharing location
- **Gray Dot**: Friend is offline
- **Real-time**: Status updates instantly when friends come online/offline

## Technical Details

### Location Accuracy
- **Mobile**: Uses device GPS with high accuracy
- **Web**: Uses browser geolocation API
- **Update Frequency**: Every 5 seconds
- **Storage**: Latest location stored in SQLite database

### Real-time Communication
- **Protocol**: WebSocket via Socket.io
- **Events**: Location updates, wave notifications, online status
- **Reliability**: Automatic reconnection on connection loss

### Database Schema
- **Users**: ID, username, password, online status
- **Locations**: User ID, lat/lng, timestamp, GPS metadata
- **Notifications**: Wave history with distance and timestamp

### Security Notes
- **Demo Only**: Uses plain text passwords (use proper hashing in production)
- **CORS**: Currently allows all origins (restrict in production)
- **Authentication**: Simple token-based (use JWT in production)

## Development

### Server Development
```bash
cd server
npm run dev  # Auto-restart on changes
```

### Client Development
```bash
npm run web  # Web development server
```

### Building for Production
```bash
# Server
cd server
npm run build
npm start

# Client
npm run build  # Build for production
```

## Troubleshooting

### Location Not Working
- **Web**: Allow location permission in browser
- **Mobile**: Enable location services in device settings
- **Network**: Check if server is running on correct port

### Connection Issues
- **Server URL**: Update `SERVER_URL` in `app/(tabs)/index.tsx` for your network
- **Firewall**: Ensure port 3001 is accessible
- **CORS**: Check browser console for CORS errors

### Compass Issues
- **Mobile**: Calibrate device compass
- **Web**: Compass is simulated for demo purposes
- **Accuracy**: Real compass accuracy varies by device

## Future Enhancements

- [ ] User registration and proper authentication
- [ ] Group location sharing
- [ ] Location history and tracking
- [ ] Push notifications for waves
- [ ] Map view integration
- [ ] Privacy controls and location sharing permissions
- [ ] Real web compass using device orientation API

## License

MIT License - Feel free to use and modify for your projects!
