(function (root) {
 'use strict';
 let names = Object.create(null);
 const display = id => Object.prototype.hasOwnProperty.call(names, id) ? names[id] : String(id || '');
 const clean = value => {
  const name = String(value || '').trim();
  if (!name || name.length > 40 || /[<>\u0000-\u001f]/.test(name)) throw new Error('名稱須為 1 至 40 字，且不可包含換行或角括號');
  return name;
 };
 root.BranchNames = {
  display,
  set(value) { names = value && typeof value === 'object' && !Array.isArray(value) ? value : Object.create(null); },
  async renameBranch(db, ref, id, value) {
   const name = clean(value);
   await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : {};
    const list = data.list || [];
    const labels = data.names || {};
    if (!list.includes(id)) throw new Error('分店已變更，請重新整理');
    if (list.some(other => other !== id && (other === name || (labels[other] || other) === name))) throw new Error('已有相同名稱的分店');
    // Keep branch identifiers stable: existing paths, staff memberships and history remain intact.
    tx.set(ref, { names: { ...labels, [id]: name } }, { merge: true });
   });
  },
  async renameZone(db, ref, id, value) {
   const name = clean(value);
   await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const zones = snap.exists ? snap.data().zones || [] : [];
    if (!zones.some(zone => zone.id === id)) throw new Error('區站已變更，請重新整理');
    if (zones.some(zone => zone.id !== id && zone.name.trim() === name)) throw new Error('已有相同名稱的區站');
    tx.set(ref, { zones: zones.map(zone => zone.id === id ? { ...zone, name } : zone) }, { merge: true });
   });
  }
 };
})(typeof window !== 'undefined' ? window : globalThis);
