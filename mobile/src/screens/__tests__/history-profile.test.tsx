import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlatList } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { HistoryScreen } from '../HistoryScreen';
import { ProfileScreen } from '../ProfileScreen';
import { en } from '../../i18n/en';
import { ar } from '../../i18n/ar';
import { FakeApi, apiError, json, scanView } from '../../test/fakeApi';
import { SESSION_KEY, renderScreen, resetWorld, storeSession } from '../../test/harness';
import { memorySecureStore, notificationState } from '../../test/mocks';

let api: FakeApi;
beforeEach(async () => {
  api = await resetWorld();
  storeSession();
});

const TOTAL = 45;
const pages = (call: { query: URLSearchParams }) => {
  const page = Number(call.query.get('page'));
  const size = Number(call.query.get('page_size'));
  const items = Array.from({ length: TOTAL }, (_, i) => scanView(i + 1)).slice((page - 1) * size, page * size);
  return json({ items, page, page_size: size, total: TOTAL });
};

describe('History', () => {
  it('loads page 1 and appends page 2 and 3 on scroll (infinite pagination)', async () => {
    api.on('GET /scans/my', pages);
    renderScreen(HistoryScreen);
    expect(await screen.findByText('Cleaned Room 1')).toBeTruthy();
    expect(screen.getByText(en.history.confirmed(TOTAL))).toBeTruthy();
    const rows = () => (screen.UNSAFE_getByType(FlatList).props.data as unknown[]).length;
    expect(rows()).toBe(20);
    expect(api.calls.filter((c) => c.path === '/scans/my')[0]?.query.get('page')).toBe('1');

    const list = screen.UNSAFE_getByType(FlatList);
    await act(async () => list.props.onEndReached());
    await waitFor(() => expect(rows()).toBe(40)); // earlier rows stay, page 2 appended
    await act(async () => list.props.onEndReached());
    await waitFor(() => expect(rows()).toBe(45));
    expect(api.calls.filter((c) => c.path === '/scans/my').map((c) => c.query.get('page'))).toEqual(expect.arrayContaining(['1', '2', '3']));
  });

  it('stops requesting once everything is loaded', async () => {
    api.on('GET /scans/my', (c) => {
      const items = [scanView(1), scanView(2)];
      return json({ items, page: Number(c.query.get('page')), page_size: 20, total: 2 });
    });
    renderScreen(HistoryScreen);
    await screen.findByText('Cleaned Room 1');
    const before = api.count('GET /scans/my');
    await act(async () => screen.UNSAFE_getByType(FlatList).props.onEndReached());
    expect(api.count('GET /scans/my')).toBe(before);
  });

  it('shows done pill and checklist progress per row', async () => {
    api.on('GET /scans/my', pages);
    renderScreen(HistoryScreen);
    await screen.findByText('Cleaned Room 1');
    expect(screen.getAllByText(en.status.done).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Checklist 1\/1/).length).toBeGreaterThan(0);
  });

  it('shows the empty state, and an error with retry', async () => {
    api.on('GET /scans/my', () => json({ items: [], page: 1, page_size: 20, total: 0 }));
    const first = renderScreen(HistoryScreen);
    expect(await screen.findByText(en.history.emptyTitle)).toBeTruthy();
    first.unmount();

    let fail = true;
    api.on('GET /scans/my', (c) => (fail ? apiError(500, 'History offline') : pages(c)));
    renderScreen(HistoryScreen);
    expect(await screen.findByText('History offline')).toBeTruthy();
    fail = false;
    fireEvent.press(screen.getByLabelText(en.common.retry));
    expect(await screen.findByText('Cleaned Room 1')).toBeTruthy();
  });

  it('shows skeletons while loading', async () => {
    api.on('GET /scans/my', () => new Promise<Response>(() => undefined));
    renderScreen(HistoryScreen);
    expect((await screen.findAllByTestId('skeleton')).length).toBeGreaterThan(0);
  });
});

describe('Profile', () => {
  it('shows name, email and role', async () => {
    renderScreen(ProfileScreen);
    expect(await screen.findByText('Ahmed Hassan')).toBeTruthy();
    expect(screen.getByText('staff@cleanplan.test')).toBeTruthy();
    expect(screen.getByText(en.profile.roleStaff)).toBeTruthy();
  });

  it('toggles the theme and persists it', async () => {
    renderScreen(ProfileScreen);
    const dark = await screen.findByRole('tab', { name: en.profile.dark });
    fireEvent.press(dark);
    await waitFor(async () => expect(await AsyncStorage.getItem('cleantrack.theme.v1')).toBe('dark'));
    expect(screen.getByRole('tab', { name: en.profile.dark }).props.accessibilityState.selected).toBe(true);
    fireEvent.press(screen.getByRole('tab', { name: en.profile.light }));
    await waitFor(async () => expect(await AsyncStorage.getItem('cleantrack.theme.v1')).toBe('light'));
  });

  it('switches to Arabic: strings change, layout becomes right-to-left, choice persists', async () => {
    renderScreen(ProfileScreen);
    const title = await screen.findByText(en.profile.appearance);
    expect(title.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ textAlign: 'left' })]));

    fireEvent.press(screen.getByRole('tab', { name: 'العربية' }));
    const arTitle = await screen.findByText(ar.profile.appearance);
    const flat = ([] as object[]).concat(...[arTitle.props.style].flat(3).filter(Boolean).map((s: object) => [s]));
    expect(flat).toEqual(expect.arrayContaining([expect.objectContaining({ textAlign: 'right', writingDirection: 'rtl' })]));
    expect(screen.getByText(ar.profile.signOut)).toBeTruthy();
    expect(screen.queryByText(en.profile.signOut)).toBeNull();
    expect(await AsyncStorage.getItem('cleantrack.lang.v1')).toBe('ar');
    // the email stays left-to-right inside the RTL layout
    const email = screen.getByText('staff@cleanplan.test');
    expect([email.props.style].flat(3)).toEqual(expect.arrayContaining([expect.objectContaining({ writingDirection: 'ltr' })]));

    fireEvent.press(screen.getByRole('tab', { name: 'English' }));
    expect(await screen.findByText(en.profile.signOut)).toBeTruthy();
  });

  it('enables overdue alerts: permission -> push token -> PUT /auth/me/push-token', async () => {
    api.on('PUT /auth/me/push-token', () => json({ ok: true }));
    notificationState.request = true;
    renderScreen(ProfileScreen);
    const sw = await screen.findByLabelText(en.profile.alerts);
    fireEvent(sw, 'valueChange', true);
    await waitFor(() => expect(api.count('PUT /auth/me/push-token')).toBe(1));
    expect(api.calls.find((c) => c.path === '/auth/me/push-token')?.body).toEqual({ token: 'ExponentPushToken[test]' });
    await waitFor(async () => expect(await AsyncStorage.getItem('cleantrack.overdue-alerts.v1')).toBe('1'));
  });

  it('shows a non-blocking note when permission is denied or no push token is available', async () => {
    notificationState.request = false;
    renderScreen(ProfileScreen);
    fireEvent(await screen.findByLabelText(en.profile.alerts), 'valueChange', true);
    expect(await screen.findByText(en.profile.pushDenied)).toBeTruthy();
    expect(api.count('PUT /auth/me/push-token')).toBe(0);

    notificationState.request = true;
    notificationState.tokenFails = true;
    fireEvent(screen.getByLabelText(en.profile.alerts), 'valueChange', true);
    expect(await screen.findByText(en.profile.pushUnavailable)).toBeTruthy();
  });

  it('signs out: clears the stored session', async () => {
    renderScreen(ProfileScreen);
    fireEvent.press(await screen.findByLabelText(en.profile.signOut));
    await waitFor(() => expect(memorySecureStore.map.has(SESSION_KEY)).toBe(false));
  });
});
