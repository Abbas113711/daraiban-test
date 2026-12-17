export function legacyState(value) {
 if (![22,23,24].includes(value?.version) || !Array.isArray(value.rows) || !Array.isArray(value.transactions) || !Array.isArray(value.logs)) throw new Error('ساختار پشتیبان قدیمی معتبر نیست.');
 const state = Object.create(null);
 state.raw225_daraiban_v20_snapshot = JSON.stringify(value);
 state.raw225_daraiban_v22_performance = JSON.stringify(value.performance22 || []);
 state.raw225_d21_daily_snapshots = JSON.stringify(value.dailySnapshots || []);
 return state;
}
