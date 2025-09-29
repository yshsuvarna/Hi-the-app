import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useThemeColor } from '@/hooks/use-theme-color';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import {
    Animated,
    Dimensions,
    Platform,
    StyleSheet,
    TouchableOpacity
} from 'react-native';

interface TurnDirectionPopupProps {
  visible: boolean;
  direction: 'left' | 'right' | 'straight';
  angle: number;
  distance: number;
  friendName: string;
  onClose: () => void;
  onDismiss?: () => void;
}

export function TurnDirectionPopup({
  visible,
  direction,
  angle,
  distance,
  friendName,
  onClose,
  onDismiss
}: TurnDirectionPopupProps) {
  const translateY = useRef(new Animated.Value(-200)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.8)).current;
  const screenHeight = Dimensions.get('window').height;

  // Theme colors
  const backgroundColor = useThemeColor({ light: '#f8f9fa', dark: '#2a2a2a' }, 'background');
  const textColor = useThemeColor({}, 'text');
  const borderColor = useThemeColor({ light: '#ddd', dark: '#444' }, 'text');
  const accentColor = useThemeColor({ light: '#007AFF', dark: '#0A84FF' }, 'tint');

  useEffect(() => {
    if (visible) {
      // Show animation
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          tension: 100,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          tension: 100,
          friction: 8,
          useNativeDriver: true,
        }),
      ]).start();

      // Haptic feedback
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }

      // Auto-dismiss after 4 seconds
      const timer = setTimeout(() => {
        handleDismiss();
      }, 4000);

      return () => clearTimeout(timer);
    } else {
      // Hide animation
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: -200,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.8,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible]);

  const handleDismiss = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onDismiss?.();
  };

  const getDirectionIcon = () => {
    switch (direction) {
      case 'left':
        return '↶';
      case 'right':
        return '↷';
      case 'straight':
        return '↑';
      default:
        return '→';
    }
  };

  const getDirectionColor = () => {
    switch (direction) {
      case 'left':
        return '#FF9800';
      case 'right':
        return '#4CAF50';
      case 'straight':
        return '#2196F3';
      default:
        return accentColor;
    }
  };

  const getDirectionText = () => {
    if (direction === 'straight') {
      return 'Continue straight';
    }
    return `Turn ${direction} ${angle.toFixed(0)}°`;
  };

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.container,
        {
          transform: [{ translateY }, { scale }],
          opacity,
        },
      ]}
    >
      <ThemedView
        style={[
          styles.popup,
          {
            backgroundColor,
            borderColor,
          },
        ]}
      >
        {/* Header with close button */}
        <TouchableOpacity
          style={[styles.closeButton, { backgroundColor: 'rgba(0,0,0,0.1)' }]}
          onPress={onClose}
          activeOpacity={0.7}
        >
          <ThemedText style={[styles.closeButtonText, { color: textColor }]}>
            ×
          </ThemedText>
        </TouchableOpacity>

        {/* Direction indicator */}
        <ThemedView
          style={[
            styles.directionIndicator,
            { backgroundColor: getDirectionColor() },
          ]}
        >
          <ThemedText style={styles.directionIcon}>
            {getDirectionIcon()}
          </ThemedText>
        </ThemedView>

        {/* Content */}
        <ThemedView style={styles.content}>
          <ThemedText style={[styles.directionText, { color: textColor }]}>
            {getDirectionText()}
          </ThemedText>
          
          <ThemedText style={[styles.friendText, { color: textColor }]}>
            to reach {friendName}
          </ThemedText>
          
          <ThemedText style={[styles.distanceText, { color: textColor }]}>
            {distance.toFixed(1)} km away
          </ThemedText>
        </ThemedView>

        {/* Progress bar */}
        <ThemedView style={[styles.progressContainer, { backgroundColor: 'rgba(0,0,0,0.1)' }]}>
          <Animated.View
            style={[
              styles.progressBar,
              { backgroundColor: getDirectionColor() },
            ]}
          />
        </ThemedView>

        {/* Dismiss button */}
        <TouchableOpacity
          style={[styles.dismissButton, { borderColor }]}
          onPress={handleDismiss}
          activeOpacity={0.7}
        >
          <ThemedText style={[styles.dismissButtonText, { color: textColor }]}>
            Dismiss
          </ThemedText>
        </TouchableOpacity>
      </ThemedView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 60,
    left: 20,
    right: 20,
    zIndex: 1000,
  },
  popup: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  closeButtonText: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  directionIndicator: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  directionIcon: {
    fontSize: 36,
    fontWeight: 'bold',
    color: 'white',
  },
  content: {
    alignItems: 'center',
    marginBottom: 16,
  },
  directionText: {
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 4,
  },
  friendText: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 4,
    opacity: 0.8,
  },
  distanceText: {
    fontSize: 14,
    textAlign: 'center',
    opacity: 0.6,
  },
  progressContainer: {
    width: '100%',
    height: 4,
    borderRadius: 2,
    marginBottom: 16,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    width: '100%',
    borderRadius: 2,
  },
  dismissButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
});
