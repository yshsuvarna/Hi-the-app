import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TurnDirectionPopup } from '@/components/TurnDirectionPopup';
import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';

export function TurnDirectionPopupDemo() {
  const [showPopup, setShowPopup] = useState(false);
  const [currentDemo, setCurrentDemo] = useState<'left' | 'right' | 'straight'>('left');

  const demos = [
    { direction: 'left' as const, angle: 45, distance: 2.3, friendName: 'Alice' },
    { direction: 'right' as const, angle: 90, distance: 1.8, friendName: 'Bob' },
    { direction: 'straight' as const, angle: 5, distance: 0.5, friendName: 'Charlie' },
  ];

  const showDemo = (demo: typeof demos[0]) => {
    setCurrentDemo(demo.direction);
    setShowPopup(true);
  };

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title" style={styles.title}>
        Turn Direction Popup Demo
      </ThemedText>
      
      <ThemedText style={styles.subtitle}>
        Tap a button to see the turn direction popup in action:
      </ThemedText>

      {demos.map((demo, index) => (
        <TouchableOpacity
          key={index}
          style={styles.demoButton}
          onPress={() => showDemo(demo)}
        >
          <ThemedText style={styles.demoButtonText}>
            {demo.direction === 'straight' ? 'Continue Straight' : `Turn ${demo.direction} ${demo.angle}°`}
          </ThemedText>
          <ThemedText style={styles.demoSubtext}>
            to {demo.friendName} ({demo.distance} km)
          </ThemedText>
        </TouchableOpacity>
      ))}

      <TurnDirectionPopup
        visible={showPopup}
        direction={demos.find(d => d.direction === currentDemo)?.direction || 'left'}
        angle={demos.find(d => d.direction === currentDemo)?.angle || 45}
        distance={demos.find(d => d.direction === currentDemo)?.distance || 2.3}
        friendName={demos.find(d => d.direction === currentDemo)?.friendName || 'Friend'}
        onClose={() => setShowPopup(false)}
        onDismiss={() => setShowPopup(false)}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginBottom: 20,
    textAlign: 'center',
  },
  subtitle: {
    marginBottom: 30,
    textAlign: 'center',
    opacity: 0.7,
  },
  demoButton: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderRadius: 10,
    marginBottom: 15,
    minWidth: 200,
    alignItems: 'center',
  },
  demoButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  demoSubtext: {
    color: 'white',
    fontSize: 12,
    opacity: 0.8,
  },
});
