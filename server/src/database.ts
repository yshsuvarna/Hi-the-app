import sqlite3 from 'sqlite3';
import { ConfigLoader } from './config-loader';
import { User, UserLocation, WaveNotification } from './types';

export class Database {
  private db: sqlite3.Database;

  constructor(dbPath: string) {
    // Enable WAL mode for better concurrent access
    this.db = new sqlite3.Database(dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
      if (err) {
        console.error('Error opening database:', err);
      } else {
        console.log(' Database connected successfully');
        // Enable WAL mode for better concurrent access
        this.db.run('PRAGMA journal_mode = WAL;');
        this.db.run('PRAGMA synchronous = NORMAL;');
        this.db.run('PRAGMA cache_size = 1000;');
        this.db.run('PRAGMA temp_store = MEMORY;');
      }
    });
    this.initializeTables();
  }

  private initializeTables(): void {
    // Users table with isAdmin column
    this.db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        isOnline BOOLEAN DEFAULT FALSE,
        lastSeen DATETIME DEFAULT CURRENT_TIMESTAMP,
        isAdmin BOOLEAN DEFAULT FALSE
      )
    `);

    // Add isAdmin column if it doesn't exist (for existing databases)
    this.db.run(`
      ALTER TABLE users ADD COLUMN isAdmin BOOLEAN DEFAULT FALSE
    `, (err) => {
      if (err && !err.message.includes('duplicate column name')) {
        console.error('Error adding isAdmin column:', err);
      }
    });

    // User locations table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS user_locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        altitude REAL,
        accuracy REAL,
        heading REAL,
        speed REAL,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (userId) REFERENCES users (id)
      )
    `);

    // Wave notifications table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS wave_notifications (
        id TEXT PRIMARY KEY,
        fromUserId TEXT NOT NULL,
        toUserId TEXT NOT NULL,
        message TEXT NOT NULL,
        distance REAL NOT NULL,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (fromUserId) REFERENCES users (id),
        FOREIGN KEY (toUserId) REFERENCES users (id)
      )
    `);

    // Insert users from config
    this.insertUsersFromConfig();
  }

  private insertUsersFromConfig(): void {
    const configUsers = ConfigLoader.getUsers();

    configUsers.forEach(user => {
      this.db.run(
        'INSERT OR REPLACE INTO users (id, username, password, isAdmin) VALUES (?, ?, ?, ?)',
        [user.id, user.username, user.password, user.isAdmin],
        (err) => {
          if (err) {
            console.error('Error inserting user from config:', err);
          } else {
            console.log(` User ${user.username} (${user.isAdmin ? 'Admin' : 'User'}) loaded from config`);
          }
        }
      );
    });
  }

  // User methods with better error handling
  async getUser(username: string, password: string): Promise<User | null> {
    return new Promise((resolve, reject) => {
      this.db.get(
        'SELECT * FROM users WHERE username = ? AND password = ?',
        [username, password],
        (err, row: any) => {
          if (err) {
            console.error('Database error in getUser:', err);
            reject(err);
          } else {
            resolve(row || null);
          }
        }
      );
    });
  }

  async getUserById(userId: string): Promise<User | null> {
    return new Promise((resolve, reject) => {
      this.db.get(
        'SELECT * FROM users WHERE id = ?',
        [userId],
        (err, row: any) => {
          if (err) {
            console.error('Database error in getUserById:', err);
            reject(err);
          } else {
            resolve(row || null);
          }
        }
      );
    });
  }

  async updateUserOnlineStatus(userId: string, isOnline: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'UPDATE users SET isOnline = ?, lastSeen = CURRENT_TIMESTAMP WHERE id = ?',
        [isOnline, userId],
        (err) => {
          if (err) {
            console.error('Database error in updateUserOnlineStatus:', err);
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  async getOnlineUsers(): Promise<User[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM users WHERE isOnline = TRUE',
        [],
        (err, rows: any[]) => {
          if (err) {
            console.error('Database error in getOnlineUsers:', err);
            reject(err);
          } else {
            resolve(rows || []);
          }
        }
      );
    });
  }

  async getAllUsers(): Promise<User[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM users',
        [],
        (err, rows: any[]) => {
          if (err) {
            console.error('Database error in getAllUsers:', err);
            reject(err);
          } else {
            resolve(rows || []);
          }
        }
      );
    });
  }

  async getAdminUsers(): Promise<User[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT * FROM users WHERE isAdmin = TRUE',
        [],
        (err, rows: any[]) => {
          if (err) {
            console.error('Database error in getAdminUsers:', err);
            reject(err);
          } else {
            resolve(rows || []);
          }
        }
      );
    });
  }

  // Location methods
  async updateUserLocation(userId: string, location: Omit<UserLocation, 'userId' | 'timestamp'>): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT INTO user_locations (userId, latitude, longitude, altitude, accuracy, heading, speed) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [userId, location.latitude, location.longitude, location.altitude, location.accuracy, location.heading, location.speed],
        (err) => {
          if (err) {
            console.error('Database error in updateUserLocation:', err);
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  async getUserLocations(): Promise<Record<string, Omit<UserLocation, 'userId'>>> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT userId, latitude, longitude, altitude, accuracy, heading, speed, timestamp FROM user_locations WHERE userId IN (SELECT id FROM users WHERE isOnline = TRUE)',
        [],
        (err, rows: any[]) => {
          if (err) {
            console.error('Database error in getUserLocations:', err);
            reject(err);
          } else {
            const locations: Record<string, Omit<UserLocation, 'userId'>> = {};
            rows.forEach(row => {
              locations[row.userId] = {
                latitude: row.latitude,
                longitude: row.longitude,
                altitude: row.altitude,
                accuracy: row.accuracy,
                heading: row.heading,
                speed: row.speed,
                timestamp: new Date(row.timestamp),
              };
            });
            resolve(locations);
          }
        }
      );
    });
  }

  // Notification methods
  async saveWaveNotification(notification: Omit<WaveNotification, 'timestamp'>): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        'INSERT INTO wave_notifications (id, fromUserId, toUserId, message, distance) VALUES (?, ?, ?, ?, ?)',
        [notification.id, notification.fromUserId, notification.toUserId, notification.message, notification.distance],
        (err) => {
          if (err) {
            console.error('Database error in saveWaveNotification:', err);
            reject(err);
          } else {
            resolve();
          }
        }
      );
    });
  }

  async getUserNotifications(userId: string): Promise<WaveNotification[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        'SELECT wn.*, u.username as fromUsername FROM wave_notifications wn JOIN users u ON wn.fromUserId = u.id WHERE wn.toUserId = ? ORDER BY wn.timestamp DESC LIMIT 10',
        [userId],
        (err, rows: any[]) => {
          if (err) {
            console.error('Database error in getUserNotifications:', err);
            reject(err);
          } else {
            resolve(rows || []);
          }
        }
      );
    });
  }

  // Utility methods
  async close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) {
          console.error('Error closing database:', err);
          reject(err);
        } else {
          console.log(' Database connection closed');
          resolve();
        }
      });
    });
  }

  // Method to reload users from config (useful for runtime updates)
  async reloadUsersFromConfig(): Promise<void> {
    console.log(' Reloading users from configuration...');
    this.insertUsersFromConfig();
  }
}
