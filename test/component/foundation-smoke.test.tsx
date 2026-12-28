import { render, screen } from '@testing-library/react-native';
import { Text, View } from 'react-native';

function Smoke({ label }: { label: string }) {
  return (
    <View accessibilityRole="text">
      <Text>{label}</Text>
    </View>
  );
}

describe('component test environment', () => {
  it('renders a React Native component through testing-library', async () => {
    await render(<Smoke label="ready" />);
    expect(screen.getByText('ready')).toBeTruthy();
  });
});
