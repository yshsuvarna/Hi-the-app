# Turn Direction Popup Component

A custom turn direction popup component that matches the app's design system and provides clear navigation instructions.

## Features

- **App-consistent Design**: Uses the same theming system as the rest of the app
- **Smooth Animations**: Spring and timing animations for smooth appearance and dismissal
- **Haptic Feedback**: Provides tactile feedback on mobile devices
- **Auto-dismiss**: Automatically dismisses after 4 seconds
- **Multiple Directions**: Supports left, right, and straight directions
- **Responsive**: Adapts to different screen sizes and orientations

## Usage

### Basic Usage

```tsx
import { TurnDirectionPopup } from '@/components/TurnDirectionPopup';

function MyComponent() {
  const [showPopup, setShowPopup] = useState(false);

  return (
    <TurnDirectionPopup
      visible={showPopup}
      direction="right"
      angle={45}
      distance={2.3}
      friendName="Alice"
      onClose={() => setShowPopup(false)}
      onDismiss={() => setShowPopup(false)}
    />
  );
}
```

### Props

| Prop | Type | Description |
|------|------|-------------|
| `visible` | `boolean` | Controls whether the popup is visible |
| `direction` | `'left' \| 'right' \| 'straight'` | The turn direction |
| `angle` | `number` | The angle in degrees (0-180) |
| `distance` | `number` | Distance to the destination in kilometers |
| `friendName` | `string` | Name of the person you're navigating to |
| `onClose` | `() => void` | Called when the close button is pressed |
| `onDismiss` | `() => void` | Called when the popup is dismissed |

### Integration with Main App

The popup is integrated into the main app and can be triggered by:

1. **Direction Button**: Each friend in the friends list now has a "Direction" button
2. **Automatic Triggering**: Can be triggered programmatically based on compass readings
3. **Manual Control**: Can be shown/hidden based on user interactions

### Styling

The component uses the app's theming system:

- **Light Mode**: Light background with dark text
- **Dark Mode**: Dark background with light text
- **Colors**: Direction-specific colors (orange for left, green for right, blue for straight)
- **Shadows**: Consistent shadow styling matching other popups

### Animations

- **Entry**: Slides down from top with scale and opacity animations
- **Exit**: Slides up and fades out
- **Haptic Feedback**: Medium impact on show, light impact on dismiss

### Accessibility

- **Touch Targets**: All interactive elements meet minimum touch target sizes
- **Color Contrast**: High contrast colors for text and backgrounds
- **Screen Reader**: Proper text content for screen readers

## Demo

See `TurnDirectionPopupDemo.tsx` for a complete example of how to use the component with different configurations.

## Customization

The component can be customized by modifying:

- Colors in the `getDirectionColor()` function
- Animation timings in the `useEffect` hooks
- Styling in the `styles` object
- Auto-dismiss timeout (currently 4 seconds)
