import fs from 'fs';
import path from 'path';

export interface ConfigUser {
  id: string;
  username: string;
  password: string;
  isAdmin: boolean;
}

export interface UserConfig {
  users: ConfigUser[];
}

export class ConfigLoader {
  private static config: UserConfig | null = null;

  static loadConfig(): UserConfig {
    if (this.config) {
      return this.config;
    }

    try {
      const configPath = path.join(__dirname, '../config/users.json');
      const configData = fs.readFileSync(configPath, 'utf8');
      this.config = JSON.parse(configData) as UserConfig;
      console.log(' User configuration loaded successfully');
      return this.config;
    } catch (error) {
      console.error(' Error loading user configuration:', error);
      // Return default config if file doesn't exist
      this.config = {
        users: [
          {
            id: "0",
            username: "admin",
            password: "admin",
            isAdmin: true
          }
        ]
      };
      return this.config;
    }
  }

  static getUsers(): ConfigUser[] {
    return this.loadConfig().users;
  }

  static getUserById(id: string): ConfigUser | undefined {
    return this.getUsers().find(user => user.id === id);
  }

  static getUserByUsername(username: string): ConfigUser | undefined {
    return this.getUsers().find(user => user.username === username);
  }

  static getAdminUsers(): ConfigUser[] {
    return this.getUsers().filter(user => user.isAdmin);
  }

  static getRegularUsers(): ConfigUser[] {
    return this.getUsers().filter(user => !user.isAdmin);
  }
}
