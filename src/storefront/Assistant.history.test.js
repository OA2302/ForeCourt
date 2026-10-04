import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import Assistant from './Assistant';
import { askAssistant, assistantHistory, clearAssistantChat } from '../backend';

jest.mock('../backend', () => ({
  askAssistant: jest.fn(), sendFeedback: jest.fn(), assistantHistory: jest.fn(), clearAssistantChat: jest.fn(), LIVE: true,
}));

global.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
Element.prototype.scrollIntoView = () => {};

const dealership = {
  slug: 'eko', name: 'Eko Crown Motors', currency: 'NGN', modes: { sale: true, rent: true },
  phone: '+234 813 499 0495', socialWhatsapp: '+2348134990495', email: 'sales@eko.example',
};
const KEY = 'forecourt.assistant.eko';
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
let host;
let root;

function mount(signedIn) {
  act(() => { root.render(<Assistant dealership={dealership} signedIn={signedIn} vehicles={[]} />); });
  const fab = host.querySelector('.asst-fab');
  if (fab) act(() => { fab.click(); });
}
const bubbles = () => [...host.querySelectorAll('.asst-turn .asst-msg')].map((b) => b.textContent);
async function say(text) {
  const box = host.querySelector('textarea.asst-draft');
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  act(() => { set.call(box, text); box.dispatchEvent(new Event('input', { bubbles: true })); });
  act(() => { host.querySelector('form.asst-in').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
  await flush();
}
const stored = () => JSON.parse(localStorage.getItem(KEY) || 'null');

beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

test('signed out, the chat is kept in this browser, marked as a guest chat', async () => {
  askAssistant.mockResolvedValue({ reply: 'Hi! Buying or hiring?', sig: 's1', cars: [] });
  mount(false);
  await say('hi');
  expect(askAssistant).toHaveBeenCalledWith(expect.objectContaining({ history: [] }));
  expect(bubbles()).toEqual(['hi', 'Hi! Buying or hiring?']);
  expect(stored().guest).toBe(true);
  expect(stored().msgs.map((m) => m.text)).toEqual(['hi', 'Hi! Buying or hiring?']);
});

test('signing in mid-chat keeps it: handed to the account, after what was saved before', async () => {
  askAssistant.mockResolvedValue({ reply: 'Hi! Buying or hiring?', sig: 's1', cars: [] });
  mount(false);
  await say('hi');
  assistantHistory.mockResolvedValue({
    messages: [
      { role: 'user', text: 'last week' }, { role: 'model', text: 'Older reply', sig: 'o1' },
      { role: 'user', text: 'hi' }, { role: 'model', text: 'Hi! Buying or hiring?', sig: 's1' },
    ],
    adopted: 2,
  });
  mount(true);
  await flush();
  expect(assistantHistory).toHaveBeenCalledWith({ slug: 'eko', adopt: [{ role: 'user', text: 'hi', sig: undefined }, { role: 'model', text: 'Hi! Buying or hiring?', sig: 's1' }] });
  expect(bubbles()).toEqual(['last week', 'Older reply', 'hi', 'Hi! Buying or hiring?']);
  expect(stored()).toBeNull();

  // Signed in, nothing more is written to this browser.
  askAssistant.mockResolvedValue({ reply: 'The G 63 is ₦480,000,000.', sig: 's2', cars: [] });
  await say('g wagon?');
  expect(bubbles()).toHaveLength(6);
  expect(stored()).toBeNull();

  // Signing out takes the account's conversation off the screen.
  mount(false);
  await flush();
  expect(bubbles()).toEqual([]);
  expect(stored()).toBeNull();
});

test('signed in at a shared computer, an old signed-out chat is not taken into the account', async () => {
  localStorage.setItem(KEY, JSON.stringify({ guest: true, savedAt: Date.now() - 3 * 3600_000, msgs: [{ role: 'user', text: 'someone else' }] }));
  assistantHistory.mockResolvedValue({ messages: [{ role: 'user', text: 'mine' }, { role: 'model', text: 'Yours', sig: 'm' }], adopted: 0 });
  mount(true);
  await flush();
  expect(assistantHistory).toHaveBeenCalledWith({ slug: 'eko', adopt: [] });
  expect(bubbles()).toEqual(['mine', 'Yours']);
});

test('a copy written signed in by the old version is deleted, never shown', async () => {
  localStorage.setItem(KEY, JSON.stringify({ savedAt: Date.now(), msgs: [{ role: 'user', text: 'where is my order' }, { role: 'model', text: 'Order A1 is paid', sig: 'x' }] }));
  mount(false);
  await flush();
  expect(bubbles()).toEqual([]);
  expect(stored()).toBeNull();
});

test('"New conversation" signed in deletes the saved copy, and waits for it', async () => {
  assistantHistory.mockResolvedValue({ messages: [{ role: 'user', text: 'mine' }, { role: 'model', text: 'Yours', sig: 'm' }], adopted: 0 });
  let finish;
  clearAssistantChat.mockReturnValue(new Promise((r) => { finish = r; }));
  mount(true);
  await flush();
  act(() => { host.querySelector('.asst-new').click(); });
  expect(clearAssistantChat).toHaveBeenCalledWith({ slug: 'eko' });
  expect(bubbles()).toEqual([]);
  expect(host.querySelector('textarea.asst-draft').disabled).toBe(true);
  await act(async () => { finish({ cleared: true }); });
  expect(host.querySelector('textarea.asst-draft').disabled).toBe(false);
});

test('if the saved chat cannot be fetched, the chat still works, unsaved', async () => {
  assistantHistory.mockRejectedValue(Object.assign(new Error('Unknown action'), { code: 'bad_request' }));
  askAssistant.mockResolvedValue({ reply: 'Hello!', sig: 's', cars: [] });
  mount(true);
  await flush();
  await say('hi');
  expect(bubbles()).toEqual(['hi', 'Hello!']);
  expect(stored()).toBeNull();
});

test('a number after "WhatsApp" opens WhatsApp, after "call" it rings', async () => {
  askAssistant.mockResolvedValue({ reply: 'You can call or WhatsApp +234 813 499 0495. Or just call +234 813 499 0495.', sig: 's', cars: [] });
  mount(false);
  await say('how do i reach you');
  const links = [...host.querySelectorAll('.asst-link')].map((a) => a.getAttribute('href'));
  expect(links).toHaveLength(2);
  expect(links[0]).toMatch(/wa\.me|whatsapp/);
  expect(links[1]).toBe('tel:+2348134990495');
});
