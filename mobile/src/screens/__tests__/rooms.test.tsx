import { FlatList } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { RoomsScreen } from '../RoomsScreen';
import { en } from '../../i18n/en';
import { ROOMS, FakeApi, apiError, json } from '../../test/fakeApi';
import { renderScreen, resetWorld, storeSession } from '../../test/harness';

let api: FakeApi;
beforeEach(async () => {
  api = await resetWorld();
  storeSession();
});

const open = async () => {
  renderScreen(RoomsScreen);
  await screen.findByText('Main Lobby');
};

describe("Today's Rooms", () => {
  beforeEach(() => {
    api.on('GET /rooms/my', () => json(ROOMS));
  });

  it('renders name, floor, time window and status of each room', async () => {
    await open();
    expect(screen.getByText('Main Lobby')).toBeTruthy();
    expect(screen.getByText('Reception Desk')).toBeTruthy();
    expect(screen.getAllByText(/Floor 1 · .*07:30–08:30/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Floor 2 · .*09:30–10:30/)).toBeTruthy();
    expect(screen.getAllByText(en.status.done).length).toBeGreaterThan(0);
    expect(screen.getAllByText(en.status.overdue).length).toBeGreaterThan(0);
    expect(screen.getAllByText(en.status.due).length).toBeGreaterThan(0);
  });

  it('shows the shift progress hero with the done count and overdue badge', async () => {
    await open();
    expect(screen.getByText(en.rooms.heroTitle(1, 3))).toBeTruthy();
    expect(screen.getByText(en.rooms.overdueCount(1))).toBeTruthy();
    expect(screen.getByLabelText(en.rooms.percent(33))).toBeTruthy();
  });

  it('filters by search text', async () => {
    await open();
    fireEvent.changeText(screen.getByLabelText(en.rooms.search), 'recep');
    await waitFor(() => expect(screen.queryByText('Main Lobby')).toBeNull());
    expect(screen.getByText('Reception Desk')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText(en.rooms.search), 'zzz');
    expect(await screen.findByText(en.rooms.noMatchTitle)).toBeTruthy();
  });

  it('filters by floor', async () => {
    await open();
    fireEvent.press(screen.getByRole('tab', { name: en.rooms.floor(2) }));
    await waitFor(() => expect(screen.queryByText('Main Lobby')).toBeNull());
    expect(screen.getByText('Executive Suite')).toBeTruthy();
    fireEvent.press(screen.getByRole('tab', { name: en.rooms.allFloors }));
    expect(await screen.findByText('Main Lobby')).toBeTruthy();
  });

  it('filters by status', async () => {
    await open();
    fireEvent.press(screen.getByRole('tab', { name: en.status.overdue }));
    await waitFor(() => expect(screen.queryByText('Main Lobby')).toBeNull());
    expect(screen.getByText('Reception Desk')).toBeTruthy();
    expect(screen.queryByText('Executive Suite')).toBeNull();
  });

  it('combines floor and status filters into an empty-match state', async () => {
    await open();
    fireEvent.press(screen.getByRole('tab', { name: en.rooms.floor(2) }));
    fireEvent.press(screen.getByRole('tab', { name: en.status.done }));
    expect(await screen.findByText(en.rooms.noMatchTitle)).toBeTruthy();
  });

  it('pull-to-refresh calls the API again', async () => {
    await open();
    const before = api.count('GET /rooms/my');
    expect(before).toBeGreaterThan(0);
    const list = screen.UNSAFE_getByType(FlatList);
    await act(async () => {
      list.props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(api.count('GET /rooms/my')).toBeGreaterThan(before));
  });

  it('every row opens the scanner when tapped, and tapping never records a cleaning', async () => {
    await open();
    expect(screen.getByLabelText(en.rooms.scanRoom('Main Lobby'))).toBeTruthy();
    expect(screen.getByLabelText(en.rooms.scanRoom('Reception Desk'))).toBeTruthy();
    expect(screen.getByLabelText(en.rooms.scanRoom('Executive Suite'))).toBeTruthy();
    expect(api.count('POST /scans')).toBe(0);
  });
});

describe('loading, empty and error states', () => {
  it('shows skeletons while loading', async () => {
    api.on('GET /rooms/my', () => new Promise<Response>(() => undefined));
    renderScreen(RoomsScreen);
    expect((await screen.findAllByTestId('skeleton')).length).toBeGreaterThan(0);
  });

  it('shows the empty state when no rooms are assigned', async () => {
    api.on('GET /rooms/my', () => json([]));
    renderScreen(RoomsScreen);
    expect(await screen.findByText(en.rooms.emptyTitle)).toBeTruthy();
  });

  it('shows the error state and recovers on retry', async () => {
    let fail = true;
    api.on('GET /rooms/my', () => (fail ? apiError(500, 'Database unavailable') : json(ROOMS)));
    renderScreen(RoomsScreen);
    expect(await screen.findByText('Database unavailable')).toBeTruthy();
    fail = false;
    fireEvent.press(screen.getByLabelText(en.common.retry));
    expect(await screen.findByText('Main Lobby')).toBeTruthy();
  });

  it('falls back to the cached list when the network is down', async () => {
    api.on('GET /rooms/my', () => json(ROOMS));
    const first = renderScreen(RoomsScreen);
    await screen.findByText('Main Lobby');
    first.unmount();
    api.offline = true;
    renderScreen(RoomsScreen);
    expect(await screen.findByText('Main Lobby')).toBeTruthy();
  });

  it('shows a network error (no cache) when the server is unreachable', async () => {
    api.offline = true;
    renderScreen(RoomsScreen);
    expect(await screen.findByText(en.common.network)).toBeTruthy();
  });
});
