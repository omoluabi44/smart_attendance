import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { logout, updateAccessToken } from '../features/user/userStore';

const API_URL = process.env.NEXT_PUBLIC_API_URL

// The refresh token is kept in localStorage because the API lives on another
// origin: the httpOnly cookie Django sets is not sent on cross-site XHR, so a
// body-based refresh is the only reliable path from the Vercel-hosted portal.
export const REFRESH_TOKEN_KEY = 'facepass_refresh_token';

const getStoredRefreshToken = () => {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(REFRESH_TOKEN_KEY);
};

const baseQuery = fetchBaseQuery({
  baseUrl: API_URL,
  prepareHeaders: (headers, { getState, extra }) => {
    const token = getState().user.access_token;

    if (!extra?.skipAuth && token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    return headers;
  },
  credentials: 'include',
});

const baseQueryWithReauth = async (args, api, extraOptions) => {
  let result = await baseQuery(args, api, extraOptions);

  if (result?.error?.status === 401) {
    const refresh = getStoredRefreshToken();
    if (!refresh) {
      api.dispatch(logout());
      return result;
    }

    // Try to refresh
    const refreshResult = await baseQuery(
      { url: 'auth/refresh', method: 'POST', body: { refresh } },
      { ...api, extra: { skipAuth: true } },
      extraOptions
    );

    const access = refreshResult?.data?.access || refreshResult?.data?.access_token;

    if (access) {
      api.dispatch(updateAccessToken(access));

      // Retry original request
      result = await baseQuery(args, api, extraOptions);
    } else {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(REFRESH_TOKEN_KEY);
      }
      api.dispatch(logout());
    }
  }

  return result;
};

export const baseApi = createApi({
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'StagingCourses',
    'StagingData',
    'LecturerSessions',
    'LecturerCourses',
    'SessionDashboard',
    'SessionHistory',
    'StudentSessions',
    'StudentAttendance',
    'Notifications',
    'AdminOverview',
    'AdminUsers',
    'AdminCourses',
    'AdminSessions',
  ],
  endpoints: () => ({}),
});
