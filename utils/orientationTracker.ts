import { DeviceMotion, DeviceMotionMeasurement } from 'expo-sensors';
import { Platform } from 'react-native';

interface OrientationData {
  alpha: number; // Z-axis rotation (compass heading)
  beta: number;  // X-axis rotation (front-to-back tilt)
  gamma: number; // Y-axis rotation (left-to-right tilt)
  timestamp: number;
}

interface OrientationConfig {
  updateInterval: number; // milliseconds
  threshold: number; // degrees - minimum change to trigger update
  smoothingFactor: number; // 0-1, higher = more smoothing
}

interface OrientationState {
  current: OrientationData;
  previous: OrientationData | null;
  isMoving: boolean;
  movementIntensity: number; // 0-1
  lastMovementTime: number;
}

const DEFAULT_CONFIG: OrientationConfig = {
  updateInterval: 100, // 100ms
  threshold: 2, // 2 degrees
  smoothingFactor: 0.8,
};

class OrientationTracker {
  private config: OrientationConfig;
  private state: OrientationState;
  private subscription: any = null;
  private listeners: Set<(data: OrientationData, isMoving: boolean, intensity: number) => void> = new Set();
  private isTracking: boolean = false;

  constructor(config: Partial<OrientationConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.state = {
      current: {
        alpha: 0,
        beta: 0,
        gamma: 0,
        timestamp: Date.now(),
      },
      previous: null,
      isMoving: false,
      movementIntensity: 0,
      lastMovementTime: Date.now(),
    };
  }

  public async startTracking(): Promise<boolean> {
    if (this.isTracking) {
      console.log('Orientation tracking already started');
      return true;
    }

    if (Platform.OS === 'web') {
      console.log('Device motion not available on web platform');
      return false;
    }

    try {
      // Check if device motion is available
      const isAvailable = await DeviceMotion.isAvailableAsync();
      if (!isAvailable) {
        console.log('Device motion is not available on this device');
        return false;
      }

      // Set update interval
      DeviceMotion.setUpdateInterval(this.config.updateInterval);

      // Start listening to device motion
      this.subscription = DeviceMotion.addListener(this.handleDeviceMotion.bind(this));
      
      this.isTracking = true;
      console.log('Orientation tracking started');
      return true;
    } catch (error) {
      console.error('Error starting orientation tracking:', error);
      return false;
    }
  }

  public stopTracking() {
    if (!this.isTracking) {
      return;
    }

    if (this.subscription) {
      this.subscription.remove();
      this.subscription = null;
    }

    this.isTracking = false;
    console.log('Orientation tracking stopped');
  }

  private handleDeviceMotion(motionData: DeviceMotionMeasurement) {
    const { rotation } = motionData;
    
    if (!rotation) {
      return;
    }

    const newOrientation: OrientationData = {
      alpha: this.normalizeAngle(rotation.alpha * 180 / Math.PI), // Convert to degrees
      beta: this.normalizeAngle(rotation.beta * 180 / Math.PI),
      gamma: this.normalizeAngle(rotation.gamma * 180 / Math.PI),
      timestamp: Date.now(),
    };

    // Apply smoothing
    const smoothedOrientation = this.applySmoothing(newOrientation);
    
    // Calculate movement
    const movement = this.calculateMovement(smoothedOrientation);
    
    // Update state
    this.state.previous = { ...this.state.current };
    this.state.current = smoothedOrientation;
    this.state.isMoving = movement.isMoving;
    this.state.movementIntensity = movement.intensity;
    this.state.lastMovementTime = movement.isMoving ? Date.now() : this.state.lastMovementTime;

    // Notify listeners
    this.notifyListeners(smoothedOrientation, movement.isMoving, movement.intensity);
  }

  private normalizeAngle(angle: number): number {
    // Normalize angle to 0-360 range
    while (angle < 0) angle += 360;
    while (angle >= 360) angle -= 360;
    return angle;
  }

  private applySmoothing(newData: OrientationData): OrientationData {
    if (!this.state.previous) {
      return newData;
    }

    const factor = this.config.smoothingFactor;
    const prev = this.state.previous;

    return {
      alpha: this.smoothAngle(prev.alpha, newData.alpha, factor),
      beta: this.smoothAngle(prev.beta, newData.beta, factor),
      gamma: this.smoothAngle(prev.gamma, newData.gamma, factor),
      timestamp: newData.timestamp,
    };
  }

  private smoothAngle(previous: number, current: number, factor: number): number {
    // Handle angle wrapping (e.g., 359° to 1°)
    let diff = current - previous;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    
    return this.normalizeAngle(previous + diff * (1 - factor));
  }

  private calculateMovement(newData: OrientationData): { isMoving: boolean; intensity: number } {
    if (!this.state.previous) {
      return { isMoving: false, intensity: 0 };
    }

    const prev = this.state.previous;
    
    // Calculate angular differences
    const alphaDiff = Math.abs(this.angleDifference(prev.alpha, newData.alpha));
    const betaDiff = Math.abs(this.angleDifference(prev.beta, newData.beta));
    const gammaDiff = Math.abs(this.angleDifference(prev.gamma, newData.gamma));
    
    // Calculate total movement
    const totalMovement = alphaDiff + betaDiff + gammaDiff;
    
    // Determine if moving based on threshold
    const isMoving = totalMovement > this.config.threshold;
    
    // Calculate intensity (0-1)
    const maxPossibleMovement = 180 * 3; // Maximum possible movement in one update
    const intensity = Math.min(totalMovement / maxPossibleMovement, 1);
    
    return { isMoving, intensity };
  }

  private angleDifference(angle1: number, angle2: number): number {
    let diff = angle2 - angle1;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    return diff;
  }

  private notifyListeners(data: OrientationData, isMoving: boolean, intensity: number) {
    this.listeners.forEach(callback => {
      try {
        callback(data, isMoving, intensity);
      } catch (error) {
        console.error('Error in orientation listener:', error);
      }
    });
  }

  public addListener(callback: (data: OrientationData, isMoving: boolean, intensity: number) => void) {
    this.listeners.add(callback);
    
    // Return unsubscribe function
    return () => {
      this.listeners.delete(callback);
    };
  }

  public getCurrentOrientation(): OrientationData {
    return { ...this.state.current };
  }

  public isDeviceMoving(): boolean {
    return this.state.isMoving;
  }

  public getMovementIntensity(): number {
    return this.state.movementIntensity;
  }

  public getOrientationState(): OrientationState {
    return { ...this.state };
  }

  public updateConfig(newConfig: Partial<OrientationConfig>) {
    this.config = { ...this.config, ...newConfig };
    
    if (this.isTracking) {
      DeviceMotion.setUpdateInterval(this.config.updateInterval);
    }
    
    console.log('Orientation config updated:', this.config);
  }

  public isTrackingActive(): boolean {
    return this.isTracking;
  }

  // Utility methods for common orientation queries
  public isDeviceUpright(): boolean {
    const { beta, gamma } = this.state.current;
    return Math.abs(beta) < 30 && Math.abs(gamma) < 30;
  }

  public isDeviceFacingUp(): boolean {
    const { beta } = this.state.current;
    return beta > -30 && beta < 30;
  }

  public isDeviceFacingDown(): boolean {
    const { beta } = this.state.current;
    return beta > 150 || beta < -150;
  }

  public getCompassHeading(): number {
    return this.state.current.alpha;
  }

  public getTiltAngle(): number {
    const { beta, gamma } = this.state.current;
    return Math.sqrt(beta * beta + gamma * gamma);
  }
}

// Export singleton instance
export const orientationTracker = new OrientationTracker();

// Export types and class for custom instances
export { OrientationConfig, OrientationData, OrientationState, OrientationTracker };

