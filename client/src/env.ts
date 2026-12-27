export const IS_DEMO = import.meta.env.VITE_DEMO === '1';

export const BASE_PATH = import.meta.env.BASE_URL || '/';

/** 去掉 base 末尾斜杠，供 React Router basename 使用 */
export const ROUTER_BASENAME = BASE_PATH.replace(/\/$/, '') || '/';
