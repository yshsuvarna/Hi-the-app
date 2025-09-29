export interface User {
  id: string;
  username: string;
  password: string;
  isOnline: boolean;
  lastSeen: Date;
  isAdmin: boolean;
}

export interface UserLocation {
  userId: string;
  latitude: number;
  longitude: number;
  altitude?: number | null;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  timestamp: Date;
}

export interface WaveNotification {
  id: string;
  fromUserId: string;
  toUserId: string;
  message: string;
  timestamp: Date;
  distance: number;
}

export interface AuthResponse {
  success: boolean;
  user?: User;
  token?: string;
  message?: string;
}

export interface LocationUpdate {
  userId: string;
  location: {
    latitude: number;
    longitude: number;
    altitude?: number | null;
    accuracy?: number | null;
    heading?: number | null;
    speed?: number | null;
  };
}
