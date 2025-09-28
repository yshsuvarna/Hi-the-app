# Hi The App - Server

Real-time location sharing server for the Hi The App mobile application.

## Features

- User authentication
- Real-time location tracking
- WebSocket communication with Socket.io
- SQLite database for data persistence
- Wave notifications between users
- Online user status tracking

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file:
```env
PORT=3001
NODE_ENV=development
DB_PATH=./database.sqlite
```

3. Build the TypeScript code:
```bash
npm run build
```

4. Start the development server:
```bash
npm run dev
```

Or start the production server:
```bash
npm start
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/logout` - User logout

### Users
- `GET /api/users/online` - Get online users

### Locations
- `GET /api/locations` - Get all user locations

### Notifications
- `GET /api/notifications/:userId` - Get user notifications

## Socket.io Events

### Client to Server
- `join` - Join user to room
- `locationUpdate` - Update user location
- `wave` - Send wave to another user

### Server to Client
- `onlineUsersUpdate` - Online users list updated
- `userLocationUpdate` - User location updated
- `waveSuccess` - Wave was successful
- `waveDirectionError` - Wave failed due to wrong direction
- `waveError` - Wave failed due to error

## Database Schema

### Users
- `id` - User ID
- `username` - Username
- `password` - Password (in production, use proper hashing)
- `isOnline` - Online status
- `lastSeen` - Last seen timestamp

### User Locations
- `id` - Location ID
- `userId` - User ID
- `latitude` - Latitude
- `longitude` - Longitude
- `altitude` - Altitude (optional)
- `accuracy` - GPS accuracy (optional)
- `heading` - Device heading (optional)
- `speed` - Movement speed (optional)
- `timestamp` - Location timestamp

### Wave Notifications
- `id` - Notification ID
- `fromUserId` - Sender user ID
- `toUserId` - Receiver user ID
- `message` - Notification message
- `distance` - Distance between users
- `timestamp` - Notification timestamp

## Default Users

The server comes with pre-configured demo users:
- Admin: `yash` / `adminpass`
- Friends: `alice/pass1`, `bob/pass2`, `charlie/pass3`, `diana/pass4`, `eva/pass5` 