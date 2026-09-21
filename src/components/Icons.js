const s = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' };

export const ISearch  = (p) => <svg {...s} {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>;
export const IClose   = (p) => <svg {...s} {...p}><path d="M18 6 6 18M6 6l12 12" /></svg>;
export const IHeart   = ({ filled, ...p }) => <svg {...s} fill={filled ? 'currentColor' : 'none'} {...p}><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1L12 21l7.7-7.6 1.1-1a5.5 5.5 0 0 0 0-7.8z" /></svg>;
export const IMenu    = (p) => <svg {...s} {...p}><path d="M3 6h18M3 12h18M3 18h18" /></svg>;
export const IChevron = (p) => <svg {...s} {...p}><path d="m9 6 6 6-6 6" /></svg>;
export const IArrow   = (p) => <svg {...s} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
export const ICheck   = (p) => <svg {...s} {...p}><path d="m4 12.5 5 5L20 6.5" /></svg>;
export const IPlus    = (p) => <svg {...s} {...p}><path d="M12 5v14M5 12h14" /></svg>;
export const IGauge   = (p) => <svg {...s} {...p}><path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" /><path d="M13.4 10.6 17 7M3.5 18a9 9 0 1 1 17 0" /></svg>;
export const IFuel    = (p) => <svg {...s} {...p}><path d="M3 21h10V3H3zM13 9h3a2 2 0 0 1 2 2v6a2 2 0 0 0 2 2 2 2 0 0 0 2-2V8l-3-3" /></svg>;
export const IGear    = (p) => <svg {...s} {...p}><path d="M12 3v18M6 3v6a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3V3" /><circle cx="12" cy="20" r="1.4" /></svg>;
export const IUsers   = (p) => <svg {...s} {...p}><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="3.2" /><path d="M22 20v-2a4 4 0 0 0-3-3.8" /></svg>;
export const ICal     = (p) => <svg {...s} {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>;
export const ICar     = (p) => <svg {...s} {...p}><path d="M5 17h14M3 17v-4l2-5a2 2 0 0 1 1.9-1.4h10.2A2 2 0 0 1 19 8l2 5v4" /><circle cx="7.5" cy="17" r="1.8" /><circle cx="16.5" cy="17" r="1.8" /></svg>;
export const IStore   = (p) => <svg {...s} {...p}><path d="M3 9.5 4.5 4h15L21 9.5M3 9.5h18M3 9.5v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-10" /><path d="M8 20.5V14h8v6.5" /></svg>;
export const IChart   = (p) => <svg {...s} {...p}><path d="M3 21h18M7 21V10M12 21V4M17 21v-7" /></svg>;
export const ITag     = (p) => <svg {...s} {...p}><path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.3" /></svg>;
export const IKey     = (p) => <svg {...s} {...p}><circle cx="8" cy="8" r="4.5" /><path d="m11.5 11.5 8 8M17 17l2-2M14.5 14.5l2-2" /></svg>;
export const ICog     = (p) => <svg {...s} {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.2A1.6 1.6 0 0 0 8 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H2a2 2 0 1 1 0-4h.2A1.6 1.6 0 0 0 4.6 8a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V2a2 2 0 1 1 4 0v.2a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H22a2 2 0 1 1 0 4h-.2a1.6 1.6 0 0 0-1.4 1z" /></svg>;
export const ICard    = (p) => <svg {...s} {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>;
export const IBank    = (p) => <svg {...s} {...p}><path d="M3 9.5 12 4l9 5.5M4 9.5h16M5.5 9.5v8M9.5 9.5v8M14.5 9.5v8M18.5 9.5v8M3.5 20h17" /></svg>;
export const ILogout  = (p) => <svg {...s} {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>;
export const IExternal= (p) => <svg {...s} {...p}><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" /></svg>;
export const ITrash   = (p) => <svg {...s} {...p}><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>;
export const IEdit    = (p) => <svg {...s} {...p}><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>;
export const IBolt    = (p) => <svg {...s} {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>;
export const IShield  = (p) => <svg {...s} {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>;
export const IGlobe   = (p) => <svg {...s} {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z" /></svg>;
export const IInbox   = (p) => <svg {...s} {...p}><path d="M21 12h-6l-2 3h-2l-2-3H3" /><path d="M5 5h14l2 7v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z" /></svg>;
export const IUpload  = (p) => <svg {...s} {...p}><path d="M12 16V4m-5 5 5-5 5 5" /><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>;
export const IUser    = (p) => <svg {...s} {...p}><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6" /></svg>;
export const ISort    = (p) => <svg {...s} {...p}><path d="M7 4v16m0 0-3.5-3.5M7 20l3.5-3.5M17 20V4m0 0 3.5 3.5M17 4l-3.5 3.5" /></svg>;
export const IVideo    = (p) => <svg {...s} {...p}><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m22 8-6 4 6 4z" /></svg>;
export const IChat    = (p) => <svg {...s} {...p}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-5.1A8 8 0 1 1 21 12z" /></svg>;
export const ISend    = (p) => <svg {...s} {...p}><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" /></svg>;
export const IMail    = (p) => <svg {...s} {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>;
export const IBook    = (p) => <svg {...s} {...p}><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H19v15H5.5A1.5 1.5 0 0 0 4 19.5z" /><path d="M4 19.5A1.5 1.5 0 0 1 5.5 18H19v3H5.5A1.5 1.5 0 0 1 4 19.5z" /><path d="M8 7.5h7M8 11h5" /></svg>;
export const IPhone   = (p) => <svg {...s} {...p}><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg>;

// Brand marks are solid shapes, not line art — same override IHeart uses to
// fill, so they sit at the same optical weight as each other in the footer.
const b = { ...s, fill: 'currentColor', stroke: 'none' };
export const IInstagram = (p) => <svg {...b} {...p}><path d="M12 2.2c3.2 0 3.6 0 4.8.1 3.3.1 4.8 1.7 4.9 4.9.1 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 3.2-1.7 4.8-4.9 4.9-1.3.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-3.3-.1-4.8-1.7-4.9-4.9C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.8C2.4 3.9 3.9 2.4 7.2 2.3 8.4 2.2 8.8 2.2 12 2.2zM12 0C8.7 0 8.3 0 7.1.1 2.7.3.3 2.7.1 7.1 0 8.3 0 8.7 0 12s0 3.7.1 4.9c.2 4.4 2.6 6.8 7 7 1.2.1 1.6.1 4.9.1s3.7 0 4.9-.1c4.4-.2 6.8-2.6 7-7 .1-1.2.1-1.6.1-4.9s0-3.7-.1-4.9c-.2-4.4-2.6-6.8-7-7C15.7 0 15.3 0 12 0zm0 5.8a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.4-11.8a1.4 1.4 0 1 0 0 2.9 1.4 1.4 0 0 0 0-2.9z" /></svg>;
export const IFacebook  = (p) => <svg {...b} {...p}><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4h-3V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" /></svg>;
export const ITikTok    = (p) => <svg {...b} {...p}><path d="M12.5.02c1.3-.02 2.6-.01 3.9-.02.1 1.5.6 3.1 1.8 4.2 1.1 1.1 2.7 1.6 4.2 1.8v4a10.6 10.6 0 0 1-4.1-.9 12 12 0 0 1-1.6-.9v8.5a7.4 7.4 0 0 1-1.3 3.8A7.3 7.3 0 0 1 9.6 24a7.2 7.2 0 0 1-6.9-6.4c0-.5 0-1 0-1.5a7.2 7.2 0 0 1 8.5-6.2c0 1.4 0 2.9 0 4.3a3.3 3.3 0 0 0-4.2 2 3.8 3.8 0 0 0-.1 1.6 3.3 3.3 0 0 0 3.4 2.8 3.3 3.3 0 0 0 2.7-1.6c.2-.3.4-.7.4-1.1.1-1.7.1-3.4.1-5.2V.02z" /></svg>;
export const IX         = (p) => <svg {...b} {...p}><path d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L0 1.2h7.6l5.2 6.9 6.1-6.9zm-1.3 19.4h2L6.5 3.2H4.3l13.3 17.4z" /></svg>;
export const IWhatsApp  = (p) => <svg {...b} {...p}><path d="M17.5 14.4c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1l-.9 1.2c-.2.2-.4.2-.6.1-.3-.1-1.2-.5-2.4-1.5-.9-.8-1.5-1.8-1.6-2.1-.2-.3 0-.4.1-.6l.4-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4s-1 1-1 2.5 1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.5-.3zM12 21.8a9.8 9.8 0 0 1-5-1.4l-.4-.2-3.7 1 1-3.6-.2-.4A9.8 9.8 0 1 1 12 21.8zM20.5 3.5A11.8 11.8 0 0 0 1.9 17.7L.2 24l6.4-1.7a11.8 11.8 0 0 0 5.6 1.4 11.8 11.8 0 0 0 8.3-20.2z" /></svg>;
