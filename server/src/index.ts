import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { Database } from './database';
import { LocationUpdate, WaveNotification } from './types';
import { bearing, distanceKm, generateId } from './utils';

dotenv.config();

const app = express();
const server = createServer(app);

// Enhanced CORS configuration for web support
const allowedOrigins = [
  "http://localhost:19006", 
  "http://127.0.0.1:19006", 
  "http://localhost:3000", 
  "http://127.0.0.1:3000", 
  "http://192.168.1.6:19006",
  "http://localhost:8081",
  "http://127.0.0.1:8081"
];

const io = new Server(server, {
  cors: {
    origin: allowedOrigins.concat("*"),
    methods: ["GET", "POST"],
    credentials: true
  },
  transports: ['websocket', 'polling'],
  allowEIO3: true
});

const PORT = parseInt(process.env.PORT || '3001', 10);
const DB_PATH = process.env.DB_PATH || './database.sqlite';

// Initialize database
const db = new Database(DB_PATH);

// Enhanced middleware with better CORS
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    
    if (allowedOrigins.indexOf(origin) !== -1 || origin.includes('localhost') || origin.includes('127.0.0.1')) {
      return callback(null, true);
    }
    
    // For development, allow all origins
    if (process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }
    
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());

// Add request logging middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path} - Origin: ${req.get('Origin') || 'none'}`);
  next();
});

// Store connected users
const connectedUsers = new Map<string, string>(); // socketId -> userId

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    success: true, 
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    connectedUsers: connectedUsers.size
  });
});

// Routes with enhanced error handling
app.post('/api/auth/login', async (req, res) => {
  try {
    console.log('Login attempt:', { username: req.body.username, origin: req.get('Origin') });
    
    const { username, password } = req.body;
    
    if (!username || !password) {
      console.log('Login failed: Missing credentials');
      return res.status(400).json({
        success: false,
        message: 'Username and password are required'
      });
    }

    const user = await db.getUser(username, password);
    
    if (user) {
      await db.updateUserOnlineStatus(user.id, true);
      console.log('Login successful:', { userId: user.id, username: user.username });
      
      res.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          isOnline: true
        },
        token: generateId() // Simple token for demo
      });
    } else {
      console.log('Login failed: Invalid credentials for username:', username);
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
      console.log('User logged out:', userId);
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

app.get('/api/users/online', async (req, res) => {
  try {
    const users = await db.getOnlineUsers();
    res.json({ success: true, users });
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
    const locations = await db.getAllUserLocations();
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
    const notifications = await db.getRecentNotifications(userId);
    res.json({ success: true, notifications });
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Socket.io connection handling with enhanced logging
io.on('connection', (socket) => {
  console.log('✅ User connected:', socket.id, 'from:', socket.handshake.address, 'origin:', socket.handshake.headers.origin);

  // Handle user joining
  socket.on('join', async (userId: string) => {
    try {
      connectedUsers.set(socket.id, userId);
      await db.updateUserOnlineStatus(userId, true);
      
      // Notify all clients about online users update
      const onlineUsers = await db.getOnlineUsers();
      io.emit('onlineUsersUpdate', onlineUsers);
      
      console.log(`✅ User ${userId} joined via socket ${socket.id}`);
    } catch (error) {
      console.error('❌ Join error:', error);
    }
  });

  // Handle location updates
  socket.on('locationUpdate', async (data: LocationUpdate) => {
    try {
      const { userId, location } = data;
      
      await db.updateUserLocation(userId, {
        userId,
        latitude: location.latitude,
        longitude: location.longitude,
        altitude: location.altitude,
        accuracy: location.accuracy,
        heading: location.heading,
        speed: location.speed,
        timestamp: new Date()
      });

      // Broadcast location update to all connected clients
      socket.broadcast.emit('userLocationUpdate', {
        userId,
        location
      });
      
    } catch (error) {
      console.error('❌ Location update error:', error);
    }
  });

  // Handle wave requests
  socket.on('wave', async (data: { fromUserId: string, toUserId: string, heading: number }) => {
    try {
      const { fromUserId, toUserId, heading } = data;
      
      // Get both users' locations
      const fromLocation = await db.getUserLocation(fromUserId);
      const toLocation = await db.getUserLocation(toUserId);
      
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
        
        // Get the sender's username for the notification
        const fromUser = await db.getUserById(fromUserId);
        
        // Find the receiver's socket and send notification only to them
        const receiverSocket = Array.from(connectedUsers.entries())
          .find(([socketId, userId]) => userId === toUserId)?.[0];
        
        if (receiverSocket) {
          io.to(receiverSocket).emit('waveSuccess', {
            fromUserId,
            toUserId,
            fromUsername: fromUser?.username || 'Someone',
            message: notification.message,
            distance
          });
        }
        
        // Send a different event to the sender to confirm their wave was successful
        socket.emit('waveSent', {
          toUserId,
          message: `You waved at ${fromUser?.username || 'someone'}!`
        });
        
      } else {
        // Wave failed - wrong direction
        socket.emit('waveDirectionError', {
          targetBearing,
          currentHeading: heading,
          message: `Turn towards your friend! Target bearing: ${targetBearing.toFixed(0)}°`
        });
      }
      
    } catch (error) {
      console.error('❌ Wave error:', error);
      socket.emit('waveError', { message: 'Failed to process wave' });
    }
  });

  // Handle disconnection
  socket.on('disconnect', async (reason) => {
    try {
      const userId = connectedUsers.get(socket.id);
      if (userId) {
        await db.updateUserOnlineStatus(userId, false);
        connectedUsers.delete(socket.id);
        
        // Notify all clients about online users update
        const onlineUsers = await db.getOnlineUsers();
        io.emit('onlineUsersUpdate', onlineUsers);
        
        console.log(`❌ User ${userId} disconnected from socket ${socket.id}:`, reason);
      }
    } catch (error) {
      console.error('❌ Disconnect error:', error);
    }
  });
});

// Start server - bind to all network interfaces (0.0.0.0)
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📡 Socket.io server ready for connections`);
  console.log(`🌐 Server accessible at:`);
  console.log(`   - http://localhost:${PORT}`);
  console.log(`   - http://127.0.0.1:${PORT}`);
  console.log(`   - http://192.168.1.6:${PORT}`);
  console.log(`🌐 CORS enabled for: ${allowedOrigins.join(', ')}, and development origins`);
  console.log(`📊 Database: ${DB_PATH}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log('Shutting down server...');
  db.close();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});
