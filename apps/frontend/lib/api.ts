import axios from 'axios';
import { useAuthStore } from '@/store';

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000',
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Endpoints that legitimately return 401 as part of normal usage (wrong password,
// expired/invalid reset token, etc). A 401 from one of these is a *form validation
// result*, not a sign that the user's session died — it must just bubble up to the
// caller's onError so it can show "Invalid credentials" etc. Redirecting to /login
// here would blow away that error toast with a jarring full-page reload (and, when
// already on /login, would just reload the page the user is looking at).
const PUBLIC_AUTH_PATHS = ['/auth/login', '/auth/signup', '/auth/forgot-password', '/auth/reset-password'];

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const url = error.config?.url ?? '';
      const isPublicAuthCall = PUBLIC_AUTH_PATHS.some((path) => url.includes(path));

      if (!isPublicAuthCall) {
        useAuthStore.getState().clearAuth();
        if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
          // ?expired=1 → la page de connexion explique POURQUOI l'utilisateur
          // vient d'être déconnecté (avant : atterrissage sur /login sans un mot,
          // travail en cours perdu sans explication).
          window.location.href = '/login?expired=1';
        }
      }
    }
    return Promise.reject(error);
  },
);

export default api;
