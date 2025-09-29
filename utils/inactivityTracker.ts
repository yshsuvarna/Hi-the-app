import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, AppStateStatus } from 'react-native';

interface InactivityConfig {
  inactivityThreshold: number; // milliseconds
  checkInterval: number; // milliseconds
  backgroundCheckInterval: number; // milliseconds
}

interface UserActivity {
  lastActiveTime: number;
  isActive: boolean;
  totalInactiveTime: number;
  backgroundTime: number;
}

const DEFAULT_CONFIG: InactivityConfig = {
  inactivityThreshold: 5 * 60 * 1000, // 5 minutes
  checkInterval: 30 * 1000, // 30 seconds
  backgroundCheckInterval: 2 * 60 * 1000, // 2 minutes
};

const ACTIVITY_STORAGE_KEY = 'hiapp_user_activity';

class InactivityTracker {
  private config: InactivityConfig;
  private activityState: UserActivity;
  private checkInterval: NodeJS.Timeout | null = null;
  private backgroundCheckInterval: NodeJS.Timeout | null = null;
  private appState: AppStateStatus = AppState.currentState;
  private listeners: Set<(isActive: boolean, inactiveTime: number) => void> = new Set();

  constructor(config: Partial<InactivityConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.activityState = {
      lastActiveTime: Date.now(),
      isActive: true,
      totalInactiveTime: 0,
      backgroundTime: 0,
    };
    
    this.initializeAppStateListener();
    this.loadActivityState();
  }

  private async loadActivityState() {
    try {
      const stored = await AsyncStorage.getItem(ACTIVITY_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        this.activityState = {
          ...this.activityState,
          ...parsed,
          lastActiveTime: parsed.lastActiveTime || Date.now(),
        };
      }
    } catch (error) {
      console.error('Error loading activity state:', error);
    }
  }

  private async saveActivityState() {
    try {
      await AsyncStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(this.activityState));
    } catch (error) {
      console.error('Error saving activity state:', error);
    }
  }

  private initializeAppStateListener() {
    AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      const previousAppState = this.appState;
      this.appState = nextAppState;

      if (previousAppState === 'active' && nextAppState.match(/inactive|background/)) {
        // App going to background
        this.handleAppBackground();
      } else if (previousAppState.match(/inactive|background/) && nextAppState === 'active') {
        // App coming to foreground
        this.handleAppForeground();
      }
    });
  }

  private handleAppBackground() {
    console.log('App going to background - tracking background time');
    this.activityState.backgroundTime = Date.now();
    this.startBackgroundTracking();
  }

  private handleAppForeground() {
    console.log('App coming to foreground - resuming activity tracking');
    if (this.activityState.backgroundTime > 0) {
      const backgroundDuration = Date.now() - this.activityState.backgroundTime;
      this.activityState.backgroundTime = 0;
      
      // If user was in background for a while, consider them inactive
      if (backgroundDuration > this.config.inactivityThreshold) {
        this.markInactive();
      } else {
        this.markActive();
      }
    }
    
    this.stopBackgroundTracking();
    this.startActivityTracking();
  }

  public startTracking() {
    console.log('Starting inactivity tracking');
    this.markActive();
    this.startActivityTracking();
  }

  public stopTracking() {
    console.log('Stopping inactivity tracking');
    this.stopActivityTracking();
    this.stopBackgroundTracking();
  }

  private startActivityTracking() {
    this.stopActivityTracking();
    
    this.checkInterval = setInterval(() => {
      this.checkInactivity();
    }, this.config.checkInterval);
  }

  private stopActivityTracking() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  private startBackgroundTracking() {
    this.stopBackgroundTracking();
    
    this.backgroundCheckInterval = setInterval(() => {
      this.checkBackgroundInactivity();
    }, this.config.backgroundCheckInterval);
  }

  private stopBackgroundTracking() {
    if (this.backgroundCheckInterval) {
      clearInterval(this.backgroundCheckInterval);
      this.backgroundCheckInterval = null;
    }
  }

  private checkInactivity() {
    const now = Date.now();
    const timeSinceLastActivity = now - this.activityState.lastActiveTime;
    
    if (timeSinceLastActivity >= this.config.inactivityThreshold) {
      if (this.activityState.isActive) {
        this.markInactive();
      }
    }
  }

  private checkBackgroundInactivity() {
    const now = Date.now();
    const timeSinceLastActivity = now - this.activityState.lastActiveTime;
    
    // In background, we're more lenient with inactivity detection
    const backgroundThreshold = this.config.inactivityThreshold * 2;
    
    if (timeSinceLastActivity >= backgroundThreshold) {
      if (this.activityState.isActive) {
        this.markInactive();
      }
    }
  }

  private markActive() {
    const wasInactive = !this.activityState.isActive;
    this.activityState.isActive = true;
    this.activityState.lastActiveTime = Date.now();
    
    if (wasInactive) {
      console.log('User marked as active');
      this.notifyListeners(true, 0);
    }
    
    this.saveActivityState();
  }

  private markInactive() {
    const wasActive = this.activityState.isActive;
    this.activityState.isActive = false;
    this.activityState.totalInactiveTime += Date.now() - this.activityState.lastActiveTime;
    
    if (wasActive) {
      console.log('User marked as inactive');
      this.notifyListeners(false, this.getInactiveTime());
    }
    
    this.saveActivityState();
  }

  public recordActivity() {
    this.markActive();
  }

  public isUserActive(): boolean {
    return this.activityState.isActive;
  }

  public getInactiveTime(): number {
    if (this.activityState.isActive) {
      return 0;
    }
    return Date.now() - this.activityState.lastActiveTime;
  }

  public getTotalInactiveTime(): number {
    return this.activityState.totalInactiveTime;
  }

  public getActivityState(): UserActivity {
    return { ...this.activityState };
  }

  public addListener(callback: (isActive: boolean, inactiveTime: number) => void) {
    this.listeners.add(callback);
    
    // Return unsubscribe function
    return () => {
      this.listeners.delete(callback);
    };
  }

  private notifyListeners(isActive: boolean, inactiveTime: number) {
    this.listeners.forEach(callback => {
      try {
        callback(isActive, inactiveTime);
      } catch (error) {
        console.error('Error in activity listener:', error);
      }
    });
  }

  public updateConfig(newConfig: Partial<InactivityConfig>) {
    this.config = { ...this.config, ...newConfig };
    console.log('Inactivity config updated:', this.config);
  }

  public reset() {
    this.activityState = {
      lastActiveTime: Date.now(),
      isActive: true,
      totalInactiveTime: 0,
      backgroundTime: 0,
    };
    this.saveActivityState();
    console.log('Activity state reset');
  }
}

// Export singleton instance
export const inactivityTracker = new InactivityTracker();

// Export types and class for custom instances
export { InactivityConfig, InactivityTracker, UserActivity };

