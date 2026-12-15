import { describe, expect, it } from 'vitest';
import { CoopRoomManager } from '../server/coop-room-manager';
import { WeChatPlatformAdapter } from '@platform/WeChatPlatformAdapter';

describe('M5 — 2P 4-Digit Co-op Room Manager', () => {
  it('handles room creation, guest join, auto role split, ready match start, command/snapshot relay & cleanup', () => {
    const mgr = new CoopRoomManager();
    const p1Inbox: Record<string, unknown>[] = [];
    const p2Inbox: Record<string, unknown>[] = [];
    const p3Inbox: Record<string, unknown>[] = [];

    const send1 = (s: string) => p1Inbox.push(JSON.parse(s) as Record<string, unknown>);
    const send2 = (s: string) => p2Inbox.push(JSON.parse(s) as Record<string, unknown>);
    const send3 = (s: string) => p3Inbox.push(JSON.parse(s) as Record<string, unknown>);

    // 1. P1 creates 4-digit room
    mgr.handleMessage('p1', send1, { type: 'CREATE_ROOM' });
    expect(mgr.getRoomCount()).toBe(1);
    const code = String(p1Inbox[0]?.['code']);
    expect(code).toMatch(/^\d{4}$/);

    // 2. P2 joins room -> automatically assigned P2_Front_Wrapper
    mgr.handleMessage('p2', send2, { type: 'JOIN_ROOM', code });
    const room = mgr.getRoom(code)!;
    expect(room.peers.get('p1')?.role).toBe('P1_Kitchen_Runner');
    expect(room.peers.get('p2')?.role).toBe('P2_Front_Wrapper');

    // 3. P3 rejected when room is 2/2 full
    mgr.handleMessage('p3', send3, { type: 'JOIN_ROOM', code });
    expect(p3Inbox[0]?.['type']).toBe('ERROR');

    // 4. Both ready -> START_MATCH broadcast with deterministic seed
    mgr.handleMessage('p1', send1, { type: 'SET_READY', ready: true });
    mgr.handleMessage('p2', send2, { type: 'SET_READY', ready: true });
    expect(p1Inbox.some((m) => m['type'] === 'START_MATCH')).toBe(true);
    expect(p2Inbox.some((m) => m['type'] === 'START_MATCH')).toBe(true);

    // 5. P2 sends SIM_CMD -> forwarded to P1; P1 sends SNAPSHOT -> forwarded to P2
    mgr.handleMessage('p2', send2, { type: 'SIM_CMD', cmd: { type: 'WB_SWIPE_ROLL' } });
    expect(p1Inbox.some((m) => m['type'] === 'SIM_CMD')).toBe(true);

    mgr.handleMessage('p1', send1, { type: 'SNAPSHOT', state: { score: 420 } });
    expect(p2Inbox.some((m) => m['type'] === 'SNAPSHOT')).toBe(true);

    // 6. Disconnect both -> room cleaned up
    mgr.leaveRoom('p1');
    expect(mgr.getRoom(code)?.hostPeerId).toBe('p2');
    mgr.leaveRoom('p2');
    expect(mgr.getRoomCount()).toBe(0);
  });
});

describe('M5 — WeChat Mini-Game Platform Adapter', () => {
  it('maps wx hardware capsule rect to 750×1334 @2x coords and resolves lazy chapter subpackages', async () => {
    const store = new Map<string, string>();
    const loadedSubs: string[] = [];

    (globalThis as unknown as Record<string, unknown>)['wx'] = {
      getStorageSync: (k: string) => store.get(k) ?? '',
      setStorageSync: (k: string, v: string) => store.set(k, v),
      getWindowInfo: () => ({
        windowWidth: 375,
        windowHeight: 812,
        safeArea: { top: 44, bottom: 778 },
      }),
      getMenuButtonBoundingClientRect: () => ({ left: 278, top: 48, width: 87, height: 32 }),
      loadSubpackage: (opts: { name: string; success?: () => void }) => {
        loadedSubs.push(opts.name);
        opts.success?.();
      },
    };

    expect(WeChatPlatformAdapter.isAvailable()).toBe(true);
    const wxAdapter = new WeChatPlatformAdapter();

    wxAdapter.setStorageItem('k1', 'v1');
    expect(wxAdapter.getStorageItem('k1')).toBe('v1');

    const insets = wxAdapter.getSafeAreaInsets();
    expect(insets.capsuleRect.x).toBe(556);
    expect(insets.capsuleRect.w).toBe(174);
    expect(insets.bottom).toBeGreaterThanOrEqual(34);

    expect(wxAdapter.resolveAtlasUrl('atlas_ui_hud')).toBe('./assets/atlases/atlas_ui_hud.json');
    expect(wxAdapter.resolveAtlasUrl('atlas_ch2_truck')).toBe(
      './subpackages/sub_ch2_truck/atlas_ch2_truck.json',
    );

    await wxAdapter.loadChapterSubpackage('atlas_ch2_truck');
    expect(loadedSubs).toEqual(['sub_ch2_truck']);

    delete (globalThis as unknown as Record<string, unknown>)['wx'];
  });
});
