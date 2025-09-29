import sqlite3 from 'sqlite3';
import { User, UserLocation, WaveNotification } from './types';

export class Database {
  private db: sqlite3.Database;

  constructor(dbPath: string) {
    // Enable WAL mode for better concurrent access
    this.db = new sqlite3.Database(dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
      if (err) {
        console.error('Error opening database:', err);
      } else {
        console.log('✅ Database connected successfully');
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
    // Users table
    this.db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        isOnline BOOLEAN DEFAULT FALSE,
        lastSeen DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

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

    // Insert default users
    this.insertDefaultUsers();
  }

  private insertDefaultUsers(): void {
    const defaultUsers = [
      { id: "0", username: "yash", password: "adminpass" },
      { id: "1", username: "alice", password: "pass1" },
      { id: "2", username: "bob", password: "pass2" },
      { id: "3", username: "charlie", password: "pass3" },
      { id: "4", username: "diana", password: "pass4" },
      { id: "5", username: "eva", password: "pass5" },
    ];

    defaultUsers.forEach(user => {
      this.db.run(
        'INSERT OR IGNORE INTO users (id, username, password) VALUES (?, ?, ?)',
        [user.id, user.username, user.password],
        (err) => {
          if (err && !err.message.includes('UNIQUE constraint failed')) {
            console.error('Error inserting default user:', err);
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

  // Location methods
  async updateUserLocation(userId: string, location: UserLocation): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        `INSERT INTO user_locations (userId, latitude, longitude, altitude, accuracy, heading, speed)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          location.latitude,
          location.longitude,
          location.altitude,
          location.accuracy,
          location.heading,
          location.speed
        ],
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

  async getUserLocation(userId: string): Promise<UserLocation | null> {
    return new Promise((resolve, reject) => {
      this.db.get(
        `SELECT * FROM user_locations WHERE userId = ? 
         ORDER BY timestamp DESC LIMIT 1`,
        [userId],
        (err, row: any) => {
          if (err) {
            console.error('Database error in getUserLocation:', err);
            reject(err);
          } else {
            resolve(row || null);
          }
        }
      );
    });
  }

  async getAllUserLocations(): Promise<Record<string, UserLocation>> {
    return new Promise((resolve, reject) => {
      this.db.all(
        `SELECT ul.* FROM user_locations ul
         INNER JOIN (
           SELECT userId, MAX(timestamp) as max_timestamp
           FROM user_locations
           GROUP BY userId
         ) latest ON ul.userId = latest.userId AND ul.timestamp = latest.max_timestamp`,
        (err, rows: any[]) => {
          if (err) {
            console.error('Database error in getAllUserLocations:', err);
            reject(err);
          } else {
            const locations: Record<string, UserLocation> = {};
            rows.forEach(row => {
              locations[row.userId] = row;
            });
            resolve(locations);
          }
        }
      );
    });
  }

  // Wave notification methods
  async saveWaveNotification(notification: WaveNotification): Promise<void> {
    return new Promise((resolve, reject) => {
      this.db.run(
        `INSERT INTO wave_notifications (id, fromUserId, toUserId, message, distance)
         VALUES (?, ?, ?, ?, ?)`,
        [
          notification.id,
          notification.fromUserId,
          notification.toUserId,
          notification.message,
          notification.distance
        ],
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

  async getRecentNotifications(userId: string, limit: number = 10): Promise<WaveNotification[]> {
    return new Promise((resolve, reject) => {
      this.db.all(
        `SELECT wn.*, u.username as fromUsername 
         FROM wave_notifications wn
         JOIN users u ON wn.fromUserId = u.id
         WHERE wn.toUserId = ? OR wn.fromUserId = ?
         ORDER BY wn.timestamp DESC LIMIT ?`,
        [userId, userId, limit],
        (err, rows: any[]) => {
          if (err) {
            console.error('Database error in getRecentNotifications:', err);
            reject(err);
          } else {
            resolve(rows || []);
          }
        }
      );
    });
  }

  close(): void {
    this.db.close((err) => {
      if (err) {
        console.error('Error closing database:', err);
      } else {
        console.log('✅ Database connection closed');
      }
    });
  }
}
