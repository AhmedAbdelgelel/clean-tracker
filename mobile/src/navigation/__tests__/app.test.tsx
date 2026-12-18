import fs from 'node:fs';
import path from 'node:path';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppNavigator } from '../RootNavigator';
import { en } from '../../i18n/en';
import { CHECKLIST_LABELS } from '../../config';
import { ROOMS, FakeApi, json, tokenOf } from '../../test/fakeApi';
import { cameraTest, cameraPermissionMock, pickerState } from '../../test/mocks';
import { renderSignedInApp, resetWorld, storeSession } from '../../test/harness';

let api: FakeApi;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

beforeEach(async () => {
  api = await resetWorld();
  storeSession();
  api.on('GET /rooms/my', () => json(ROOMS)).on('GET /scans/my', () => json({ items: [], page: 1, page_size: 20, total: 0 }));
  api.on('GET /photo-compressed.jpg', () => new Response('x'.repeat(4096)));
  api.withScans();
});

const openApp = async () => {
  renderSignedInApp(AppNavigator);
  await screen.findByText('Main Lobby');
};
const tab = (name: string) => screen.getByRole('tab', { name });

/** open the Scan tab and wait until its room list is loaded */
const openScanner = async () => {
  fireEvent.press(tab(en.tabs.scan));
  await screen.findByTestId('camera-view');
  await waitFor(() => expect(cameraTest.hasHandler()).toBe(true));
};
const scan = async (text: string) => {
  await act(async () => {
    cameraTest.scan(text);
  });
};

describe('bottom tabs', () => {
  it('shows Rooms · Scan · History · Profile and switches between them', async () => {
    await openApp();
    for (const label of [en.tabs.rooms, en.tabs.scan, en.tabs.history, en.tabs.profile]) {
      expect(tab(label)).toBeTruthy();
    }
    fireEvent.press(tab(en.tabs.history));
    expect(await screen.findByRole('header', { name: en.history.title })).toBeTruthy();
    fireEvent.press(tab(en.tabs.profile));
    expect(await screen.findByRole('header', { name: en.profile.title })).toBeTruthy();
    fireEvent.press(tab(en.tabs.rooms));
    expect(await screen.findByRole('header', { name: en.rooms.title })).toBeTruthy();
  });
});

describe('QR scan flow', () => {
  it('matching QR (sha256 == qr_hash) -> checklist + photo -> confirm -> confirmation', async () => {
    await openApp();
    await openScanner();
    await scan(tokenOf('Reception Desk'));
    fireEvent.press(await screen.findByLabelText(en.scan.verify('Reception Desk')));

    // screen 05: QR verified, door code, optional checklist and photo
    expect(await screen.findByText(en.confirm.verified)).toBeTruthy();
    expect(screen.getByText(tokenOf('Reception Desk'))).toBeTruthy();
    expect(screen.getByText(en.confirm.count(0, 4))).toBeTruthy();
    fireEvent.press(screen.getByRole('checkbox', { name: en.confirm.items[1] }));
    fireEvent.press(screen.getByRole('checkbox', { name: en.confirm.items[3] }));
    expect(screen.getByText(en.confirm.count(2, 4))).toBeTruthy();

    fireEvent.press(screen.getByLabelText(en.confirm.takePhoto));
    expect(await screen.findByText(/Captured \d\d:\d\d · \d+ KB/)).toBeTruthy();

    expect(api.count('POST /scans')).toBe(0); // nothing is recorded before "Confirm Cleaning"
    fireEvent.press(screen.getByLabelText(en.confirm.confirmBtn));

    expect(await screen.findByText(en.done.confirmed)).toBeTruthy();
    expect(screen.getByText(en.done.saved)).toBeTruthy();

    const post = api.calls.find((c) => c.method === 'POST' && c.path === '/scans');
    const body = post?.body as { scan_id: string; qr_token: string; scanned_at: string; checklist: { label: string; done: boolean }[] };
    expect(body.scan_id).toMatch(UUID);
    expect(body.qr_token).toBe(tokenOf('Reception Desk'));
    expect(new Date(body.scanned_at).toISOString()).toBe(body.scanned_at);
    expect(body.checklist).toEqual(CHECKLIST_LABELS.map((label, i) => ({ label, done: i === 1 || i === 3 })));
    // photo goes to POST /scans/:id/photo afterwards
    expect(api.calls.some((c) => c.method === 'POST' && c.path === `/scans/${body.scan_id}/photo`)).toBe(true);
  });

  it('checklist and photo are optional', async () => {
    await openApp();
    await openScanner();
    await scan(tokenOf('Executive Suite'));
    fireEvent.press(await screen.findByLabelText(en.scan.verify('Executive Suite')));
    fireEvent.press(await screen.findByLabelText(en.confirm.confirmBtn));
    expect(await screen.findByText(en.done.confirmed)).toBeTruthy();
    const body = api.calls.find((c) => c.path === '/scans')?.body as { checklist: { done: boolean }[] };
    expect(body.checklist.every((i) => !i.done)).toBe(true);
    expect(api.calls.some((c) => c.path.endsWith('/photo'))).toBe(false);
  });

  it('rejects an unknown QR with a clear error and allows scanning again', async () => {
    await openApp();
    await openScanner();
    await scan('SOME-OTHER-QR');
    expect(await screen.findByText(en.scan.unknown)).toBeTruthy();
    expect(screen.queryByLabelText(/^Verify /)).toBeNull();
    fireEvent.press(screen.getByLabelText(en.scan.scanAgain));
    await waitFor(() => expect(screen.queryByText(en.scan.unknown)).toBeNull());
    await scan(tokenOf('Main Lobby'));
    expect(await screen.findByLabelText(en.scan.verify('Main Lobby'))).toBeTruthy();
    expect(api.count('POST /scans')).toBe(0);
  });

  it('ignores repeated barcode events for the same QR (no double verify)', async () => {
    await openApp();
    await openScanner();
    await scan(tokenOf('Main Lobby'));
    await scan('SOMETHING-ELSE');
    expect(await screen.findByLabelText(en.scan.verify('Main Lobby'))).toBeTruthy();
    expect(screen.queryByText(en.scan.unknown)).toBeNull();
  });

  it('toggles the torch', async () => {
    await openApp();
    await openScanner();
    expect(cameraTest.torch()).toBe(false);
    fireEvent.press(screen.getByLabelText(en.scan.torch(false)));
    await waitFor(() => expect(cameraTest.torch()).toBe(true));
    expect(screen.getByLabelText(en.scan.torch(true))).toBeTruthy();
  });

  it('shows the permission state when camera access is denied', async () => {
    cameraPermissionMock.set({ granted: false, canAskAgain: true });
    await openApp();
    fireEvent.press(tab(en.tabs.scan));
    expect(await screen.findByText(en.scan.camNeeded)).toBeTruthy();
    expect(screen.getByLabelText(en.scan.allowCamera)).toBeTruthy();
    expect(screen.queryByTestId('camera-view')).toBeNull();
  });

  it('keeps going when the photo permission is denied (photo is optional)', async () => {
    pickerState.permissionGranted = false;
    await openApp();
    await openScanner();
    await scan(tokenOf('Main Lobby'));
    fireEvent.press(await screen.findByLabelText(en.scan.verify('Main Lobby')));
    fireEvent.press(await screen.findByLabelText(en.confirm.takePhoto));
    expect(await screen.findByText(en.confirm.camDenied)).toBeTruthy();
    fireEvent.press(screen.getByLabelText(en.confirm.confirmBtn));
    expect(await screen.findByText(en.done.confirmed)).toBeTruthy();
  });

  it('shows the server error and stays on the screen when the scan is rejected', async () => {
    api.on('POST /scans', () => json({ statusCode: 403, error: 'Forbidden', message: 'Room is not assigned to you' }, 403));
    await openApp();
    await openScanner();
    await scan(tokenOf('Main Lobby'));
    fireEvent.press(await screen.findByLabelText(en.scan.verify('Main Lobby')));
    fireEvent.press(await screen.findByLabelText(en.confirm.confirmBtn));
    expect(await screen.findByText('Room is not assigned to you')).toBeTruthy();
    expect(screen.queryByText(en.done.confirmed)).toBeNull();
  });
});

describe('no manual check-off', () => {
  const src = path.resolve(__dirname, '../..');
  const read = (rel: string) => fs.readFileSync(path.join(src, rel), 'utf8');

  it('only the post-scan confirmation screen can record a cleaning', () => {
    const offenders = ['screens', 'components', 'navigation']
      .flatMap((d) => fs.readdirSync(path.join(src, d)).map((f) => `${d}/${f}`))
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => /submitScan|createScan|syncScans/.test(read(f)));
    expect(offenders).toEqual(['screens/ConfirmScreen.tsx']);
  });

  it('only the scanner passes a verified room (with its scanned QR token) to the confirmation screen', () => {
    const navs = ['screens', 'components', 'navigation']
      .flatMap((d) => fs.readdirSync(path.join(src, d)).map((f) => `${d}/${f}`))
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => /navigate\('Confirm'|replace\('Confirm'/.test(read(f)));
    expect(navs).toEqual(['screens/ScanScreen.tsx']);
  });

  it('rooms list rows are not a check-off: the only row action opens the scanner', async () => {
    await openApp();
    fireEvent.press(screen.getByLabelText(en.rooms.scanRoom('Reception Desk')));
    expect(await screen.findByTestId('camera-view')).toBeTruthy();
    expect(api.count('POST /scans')).toBe(0);
    expect(api.count('POST /scans/sync')).toBe(0);
  });
});
