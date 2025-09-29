import cors from 'cors';
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { ConfigLoader } from './config-loader';
import { Database } from './database';
import { LocationUpdate, User, WaveNotification } from './types';

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database
const db = new Database('./database.sqlite');

// Store connected users with their admin status
const connectedUsers = new Map<string, { userId: string, isAdmin: boolean }>();

// Utility functions
function generateId(): string {
  return Date.now().toString() + Math.random().toString(36).substr(2, 9);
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

// API Routes
app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Configuration endpoint - serves user configuration to clients
app.get('/api/config/users', (req, res) => {
  try {
    const users = ConfigLoader.getUsers();
    res.json({ 
      success: true, 
      users: users.map(user => ({
        id: user.id,
        username: user.username,
        isAdmin: user.isAdmin
        // Note: We don't send passwords to the client for security
      }))
    });
  } catch (error) {
    console.error('Get config error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username and password are required'
      });
    }

    const user = await db.getUser(username, password);
    
    if (user) {
      // Update user online status
      await db.updateUserOnlineStatus(user.id, true);
      
      res.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          isAdmin: user.isAdmin
        }
      });
    } else {
      res.status(401).json({
        success: false,
        message: 'Invalid username or password'
      });
    }
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const { userId } = req.body;
    
    if (userId) {
      await db.updateUserOnlineStatus(userId, false);
    }
    
    res.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Modified API endpoint to filter online users based on requesting user's role
app.get('/api/users/online', async (req, res) => {
  try {
    const { userId } = req.query;
    
    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'userId parameter is required'
      });
    }

    // Get the requesting user's admin status
    const requestingUser = await db.getUserById(userId as string);
    if (!requestingUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const allOnlineUsers = await db.getOnlineUsers();
    
    // Filter users based on admin status
    let visibleUsers: User[];
    if (requestingUser.isAdmin) {
      // Admin can see all online users
      visibleUsers = allOnlineUsers;
    } else {
      // Regular users can only see admin users
      visibleUsers = allOnlineUsers.filter(user => user.isAdmin);
    }

    res.json({ success: true, users: visibleUsers });
  } catch (error) {
    console.error('Get online users error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.get('/api/locations', async (req, res) => {
  try {
    const locations = await db.getUserLocations();
    res.json({ success: true, locations });
  } catch (error) {
    console.error('Get locations error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.get('/api/notifications/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const notifications = await db.getUserNotifications(userId);
    res.json({ success: true, notifications });
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.get('/api/users/nearby', async (req, res) => {
  try {
    const { userId, lat, lng, radius } = req.query;
    
    if (!userId || !lat || !lng) {
      return res.status(400).json({
        success: false,
        message: 'userId, lat, and lng parameters are required'
      });
    }

    const searchRadius = radius ? parseFloat(radius as string) : 1000; // Default 1km
    const userLat = parseFloat(lat as string);
    const userLng = parseFloat(lng as string);

    // Get all user locations
    const allLocations = await db.getUserLocations();
    
    // Convert Record to array and filter nearby users
    const locationEntries = Object.entries(allLocations);
    const nearbyUsers = locationEntries
      .filter(([locationUserId, location]) => locationUserId !== userId)
      .map(([locationUserId, location]) => {
        const distance = calculateDistance(
          userLat,
          userLng,
          location.latitude,
          location.longitude
        );
        return {
          userId: locationUserId,
          ...location,
          distance
        };
      })
      .filter((locationWithDistance) => locationWithDistance.distance <= searchRadius)
      .sort((a, b) => a.distance - b.distance);

    // Get user details for nearby users
    const nearbyUsersWithDetails = await Promise.all(
      nearbyUsers.map(async (locationWithDistance) => {
        const user = await db.getUserById(locationWithDistance.userId);
        return {
          id: user?.id,
          username: user?.username,
          isAdmin: user?.isAdmin,
          location: {
            latitude: locationWithDistance.latitude,
            longitude: locationWithDistance.longitude,
            altitude: locationWithDistance.altitude,
            accuracy: locationWithDistance.accuracy,
            heading: locationWithDistance.heading,
            speed: locationWithDistance.speed,
            timestamp: locationWithDistance.timestamp
          },
          distance: locationWithDistance.distance
        };
      })
    );

    res.json({ 
      success: true, 
      nearbyUsers: nearbyUsersWithDetails.filter((user) => user.id) // Remove any null users
    });
  } catch (error) {
    console.error('Get nearby users error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

app.post('/api/locations', async (req, res) => {
  try {
    const { userId, location } = req.body;
    
    if (!userId || !location) {
      return res.status(400).json({
        success: false,
        message: 'userId and location are required'
      });
    }

    await db.updateUserLocation(userId, {
      latitude: location.latitude,
      longitude: location.longitude,
      altitude: location.altitude,
      accuracy: location.accuracy,
      heading: location.heading,
      speed: location.speed
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Update location error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Helper function to calculate distance between two coordinates
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = lat1 * Math.PI/180;
  const φ2 = lat2 * Math.PI/180;
  const Δφ = (lat2-lat1) * Math.PI/180;
  const Δλ = (lon2-lon1) * Math.PI/180;

  const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) +
          Math.cos(φ1) * Math.cos(φ2) *
          Math.sin(Δλ/2) * Math.sin(Δλ/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

  return R * c;
}

// Socket.io connection handling with enhanced logging
io.on('connection', (socket) => {
  console.log(` New client connected: ${socket.id}`);

  // Handle user joining
  socket.on('join', async (userId: string) => {
    try {
      // Get user info to determine admin status
      const user = await db.getUserById(userId);
      if (!user) {
        socket.emit('error', { message: 'User not found' });
        return;
      }

      // Store the connection with admin status
      connectedUsers.set(socket.id, { userId, isAdmin: user.isAdmin });
      
      // Update user online status
      await db.updateUserOnlineStatus(userId, true);
      
      // Notify all clients about online users update with filtered data
      const allOnlineUsers = await db.getOnlineUsers();
      
      // Send filtered online users to each connected client based on their role
      connectedUsers.forEach((userInfo, socketId) => {
        let visibleUsers: User[];
        if (userInfo.isAdmin) {
          // Admin can see all online users
          visibleUsers = allOnlineUsers;
        } else {
          // Regular users can only see admin users
          visibleUsers = allOnlineUsers.filter(user => user.isAdmin);
        }
        
        io.to(socketId).emit('onlineUsersUpdate', visibleUsers);
      });
      
      console.log(` User ${userId} (${user.isAdmin ? 'admin' : 'regular'}) joined via socket ${socket.id}`);
    } catch (error) {
      console.error(' Join error:', error);
    }
  });

  // Handle location updates
  socket.on('locationUpdate', async (data: LocationUpdate) => {
    try {
      const { userId, location } = data;
      
      await db.updateUserLocation(userId, {
        latitude: location.latitude,
        longitude: location.longitude,
        altitude: location.altitude,
        accuracy: location.accuracy,
        heading: location.heading,
        speed: location.speed
      });

      // Broadcast location update to all connected clients
      socket.broadcast.emit('userLocationUpdate', {
        userId,
        location
      });
      
    } catch (error) {
      console.error(' Location update error:', error);
    }
  });

  // Handle wave requests
  socket.on('wave', async (data: { fromUserId: string, toUserId: string, heading: number }) => {
    try {
      const { fromUserId, toUserId, heading } = data;
      
      // Get all user locations
      const allLocations = await db.getUserLocations();
      const fromLocation = allLocations[fromUserId];
      const toLocation = allLocations[toUserId];
      
      if (!fromLocation || !toLocation) {
        socket.emit('waveError', { message: 'Location not available for one or both users' });
        return;
      }

      // Calculate distance and bearing
      const distance = distanceKm(
        fromLocation.latitude,
        fromLocation.longitude,
        toLocation.latitude,
        toLocation.longitude
      );
      
      const targetBearing = bearing(
        fromLocation.latitude,
        fromLocation.longitude,
        toLocation.latitude,
        toLocation.longitude
      );

      // Check if user is facing the right direction (within 20 degrees)
      const angleDiff = Math.abs(heading - targetBearing);
      const normalizedDiff = Math.min(angleDiff, 360 - angleDiff);
      
      if (normalizedDiff < 20) {
        // Wave successful - save notification
        const notification: WaveNotification = {
          id: generateId(),
          fromUserId,
          toUserId,
          message: `waved at you from ${distance.toFixed(1)} km away!`,
          distance,
          timestamp: new Date()
        };
        
        await db.saveWaveNotification(notification);
        
        // Get all users to find the sender's and receiver's username
        const allUsers = await db.getAllUsers();
        const fromUser = allUsers.find(user => user.id === fromUserId);
        const toUser = allUsers.find(user => user.id === toUserId);
        
        // Find the receiver's socket and send notification only to them
        const receiverSocket = Array.from(connectedUsers.entries())
          .find(([socketId, userInfo]) => userInfo.userId === toUserId)?.[0];
        
        if (receiverSocket) {
          io.to(receiverSocket).emit('waveReceived', {
            fromUserId,
            toUserId,
            fromUsername: fromUser?.username || 'Someone',
            message: notification.message,
            distance
          });
        }
        
        // Send a different event to the sender to confirm their wave was successful
        socket.emit('waveSent', {
          fromUserId,
          toUserId,
          fromUsername: fromUser?.username || 'Someone',
          toUsername: toUser?.username || 'Someone',
          message: notification.message,
          distance
        });
        
        console.log(` Wave successful from ${fromUser?.username || fromUserId} to ${toUserId}`);
      } else {
        // Wave failed - wrong direction
        const direction = heading < targetBearing ? 'right' : 'left';
        const degrees = Math.min(normalizedDiff, 360 - normalizedDiff);
        
        socket.emit('waveDirectionError', {
          targetBearing,
          currentHeading: heading,
          message: `Turn ${direction} ${degrees.toFixed(0)} degrees to face your friend`
        });
        
        console.log(` Wave failed - wrong direction from ${fromUserId} to ${toUserId}`);
      }
    } catch (error) {
      console.error(' Wave error:', error);
      socket.emit('waveError', { message: 'An error occurred while processing your wave' });
    }
  });

  // Handle disconnection
  socket.on('disconnect', async () => {
    try {
      const userInfo = connectedUsers.get(socket.id);
      if (userInfo) {
        // Update user offline status
        await db.updateUserOnlineStatus(userInfo.userId, false);
        
        // Remove from connected users
        connectedUsers.delete(socket.id);
        
        // Notify all clients about online users update with filtered data
        const allOnlineUsers = await db.getOnlineUsers();
        
        // Send filtered online users to each connected client based on their role
        connectedUsers.forEach((userInfo, socketId) => {
          let visibleUsers: User[];
          if (userInfo.isAdmin) {
            // Admin can see all online users
            visibleUsers = allOnlineUsers;
          } else {
            // Regular users can only see admin users
            visibleUsers = allOnlineUsers.filter(user => user.isAdmin);
          }
          
          io.to(socketId).emit('onlineUsersUpdate', visibleUsers);
        });
        
        console.log(` User ${userInfo.userId} disconnected from socket ${socket.id}`);
      }
    } catch (error) {
      console.error(' Disconnect error:', error);
    }
  });
});

// Start server
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(` Server running on port ${PORT}`);
  console.log(` Health check: http://localhost:${PORT}/health`);
  console.log(`  Config endpoint: http://localhost:${PORT}/api/config/users`);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log(' Shutting down server...');
  await db.close();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log(' Shutting down server...');
  await db.close();
  process.exit(0);
});
