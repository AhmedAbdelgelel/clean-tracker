import React from 'react';
import { Text as RNText } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { en } from '../../i18n/en';
import { useAuth } from '../AuthContext';
import { api as client } from '../../api/client';
import { AuthNavigator } from '../../navigation/RootNavigator';
import { SESSION_KEY, renderApp, resetWorld, storeSession } from '../../test/harness';
import { FakeApi, STAFF, apiError, json, session } from '../../test/fakeApi';
import { memorySecureStore } from '../../test/mocks';

function Gate(): React.JSX.Element {
  const { status } = useAuth();
  if (status === 'loading') return <RNText>loading</RNText>;
  if (status === 'signedIn') return <RNText testID="signed-in">signed in</RNText>;
  return (
    <NavigationContainer>
      <AuthNavigator />
    </NavigationContainer>
  );
}

let api: FakeApi;
beforeEach(async () => {
  api = await resetWorld();
});
afterEach(() => jest.useRealTimers());

const fill = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);

describe('login', () => {
  it('validates email and password before calling the API', async () => {
    renderApp(<Gate />);
    fireEvent.press(await screen.findByLabelText(en.auth.signIn));
    expect(await screen.findByText(en.auth.errEmail)).toBeTruthy();
    fill(en.auth.email, 'staff@cleanplan.test');
    fireEvent.press(screen.getByLabelText(en.auth.signIn));
    expect(await screen.findByText(en.auth.errPassword)).toBeTruthy();
    expect(api.count('POST /auth/login')).toBe(0);
  });

  it('shows the server error for bad credentials', async () => {
    api.on('POST /auth/login', () => apiError(401, 'Invalid login credentials'));
    renderApp(<Gate />);
    await screen.findByLabelText(en.auth.signIn);
    fill(en.auth.email, 'staff@cleanplan.test');
    fill(en.auth.password, 'wrong');
    fireEvent.press(screen.getByLabelText(en.auth.signIn));
    expect(await screen.findByText('Invalid login credentials')).toBeTruthy();
    expect(memorySecureStore.map.has(SESSION_KEY)).toBe(false);
  });

  it('stores the session JWT in SecureStore and signs in', async () => {
    api.on('POST /auth/login', () => json({ user: STAFF, session: session() }));
    renderApp(<Gate />);
    await screen.findByLabelText(en.auth.signIn);
    fill(en.auth.email, ' staff@cleanplan.test ');
    fill(en.auth.password, 'Staff123!');
    fireEvent.press(screen.getByLabelText(en.auth.signIn));
    await screen.findByTestId('signed-in');
    const body = api.calls.find((c) => c.path === '/auth/login')?.body;
    expect(body).toEqual({ email: 'staff@cleanplan.test', password: 'Staff123!' });
    const stored = JSON.parse(memorySecureStore.map.get(SESSION_KEY) ?? '{}') as { session: { access_token: string } };
    expect(stored.session.access_token).toBe('jwt-token');
  });

  it('shows a network error message when the server is unreachable', async () => {
    api.offline = true;
    renderApp(<Gate />);
    await screen.findByLabelText(en.auth.signIn);
    fill(en.auth.email, 'staff@cleanplan.test');
    fill(en.auth.password, 'Staff123!');
    fireEvent.press(screen.getByLabelText(en.auth.signIn));
    expect(await screen.findByText(/Cannot reach the server/)).toBeTruthy();
  });
});

describe('registration', () => {
  const open = async () => {
    renderApp(<Gate />);
    fireEvent.press(await screen.findByText(en.auth.createLink));
    await screen.findByLabelText(en.auth.createBtn);
  };

  it('validates name, email and password length', async () => {
    await open();
    fireEvent.press(screen.getByLabelText(en.auth.createBtn));
    expect(await screen.findByText(en.auth.errName)).toBeTruthy();
    fill(en.auth.fullName, 'Sara El-Sayed');
    fireEvent.press(screen.getByLabelText(en.auth.createBtn));
    expect(await screen.findByText(en.auth.errEmail)).toBeTruthy();
    fill(en.auth.email, 'sara@work.test');
    fill(en.auth.password, 'short');
    fireEvent.press(screen.getByLabelText(en.auth.createBtn));
    expect(await screen.findByText(en.auth.errPwLen)).toBeTruthy();
    expect(api.count('POST /auth/register')).toBe(0);
  });

  it('signs in straight away when the API returns a session', async () => {
    api.on('POST /auth/register', () => json({ user: STAFF, session: session() }, 201));
    await open();
    fill(en.auth.fullName, 'Sara El-Sayed');
    fill(en.auth.email, 'sara@work.test');
    fill(en.auth.password, 'Passw0rd!x');
    fireEvent.press(screen.getByLabelText(en.auth.createBtn));
    await screen.findByTestId('signed-in');
    expect(api.calls.find((c) => c.path === '/auth/register')?.body).toEqual({
      name: 'Sara El-Sayed',
      email: 'sara@work.test',
      password: 'Passw0rd!x',
    });
  });

  it('asks the user to confirm their email when no session is returned', async () => {
    api.on('POST /auth/register', () => json({ user: STAFF, session: null }, 201));
    await open();
    fill(en.auth.fullName, 'Sara El-Sayed');
    fill(en.auth.email, 'sara@work.test');
    fill(en.auth.password, 'Passw0rd!x');
    fireEvent.press(screen.getByLabelText(en.auth.createBtn));
    expect(await screen.findByText(/Check your email to confirm/)).toBeTruthy();
  });

  it('surfaces a server error (duplicate email)', async () => {
    api.on('POST /auth/register', () => apiError(409, 'User already registered'));
    await open();
    fill(en.auth.fullName, 'Sara El-Sayed');
    fill(en.auth.email, 'sara@work.test');
    fill(en.auth.password, 'Passw0rd!x');
    fireEvent.press(screen.getByLabelText(en.auth.createBtn));
    expect(await screen.findByText('User already registered')).toBeTruthy();
  });
});

describe('forgot password', () => {
  it('posts the email to /auth/forgot-password and shows the generic message', async () => {
    api.on('POST /auth/forgot-password', () => json({ message: 'If that email exists, a reset link was sent.' }));
    renderApp(<Gate />);
    fireEvent.press(await screen.findByText(en.auth.forgot));
    await screen.findByText(en.auth.sendReset);
    fireEvent.press(screen.getByLabelText(en.auth.sendReset));
    expect(await screen.findByText(en.auth.errEmail)).toBeTruthy();
    fill(en.auth.email, 'staff@cleanplan.test');
    fireEvent.press(screen.getByLabelText(en.auth.sendReset));
    expect(await screen.findByText('If that email exists, a reset link was sent.')).toBeTruthy();
    expect(api.calls.find((c) => c.path === '/auth/forgot-password')?.body).toEqual({ email: 'staff@cleanplan.test' });
  });
});

describe('session lifecycle', () => {
  it('restores a valid session from SecureStore', async () => {
    storeSession(3600);
    renderApp(<Gate />);
    await screen.findByTestId('signed-in');
  });

  it('ignores and clears an already expired stored session', async () => {
    storeSession(-10);
    renderApp(<Gate />);
    await screen.findByLabelText(en.auth.signIn);
    expect(memorySecureStore.map.has(SESSION_KEY)).toBe(false);
  });

  it('auto-logs out when the JWT reaches expires_at', async () => {
    jest.useFakeTimers();
    storeSession(60);
    renderApp(<Gate />);
    await screen.findByTestId('signed-in');
    await act(async () => {
      jest.advanceTimersByTime(61_000);
    });
    await waitFor(() => expect(screen.queryByTestId('signed-in')).toBeNull());
    expect(await screen.findByText(en.auth.expired)).toBeTruthy();
    expect(memorySecureStore.map.has(SESSION_KEY)).toBe(false);
  });

  it('auto-logs out on any 401 from an authenticated request', async () => {
    storeSession(3600);
    api.on('GET /rooms/my', () => apiError(401, 'jwt expired'));
    
    renderApp(<Gate />);
    await screen.findByTestId('signed-in');
    await act(async () => {
      await client.myRooms().catch(() => undefined);
    });
    await screen.findByLabelText(en.auth.signIn);
    expect(memorySecureStore.map.has(SESSION_KEY)).toBe(false);
  });

  it('sends the bearer token and Accept-Language on authenticated calls', async () => {
    storeSession(3600);
    api.on('GET /rooms/my', () => json([]));
    
    renderApp(<Gate />);
    await screen.findByTestId('signed-in');
    await client.myRooms();
    const call = api.calls.find((c) => c.path === '/rooms/my');
    expect(call?.headers.get('Authorization')).toBe('Bearer jwt-token');
    expect(call?.headers.get('Accept-Language')).toBe('en');
  });
});
