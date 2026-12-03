import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth, getToken } from './api.js';
import { PageSkeleton } from './components/Skeleton.jsx';
import Layout from './components/Layout.jsx';
import BackButtonHandler from './components/BackButtonHandler.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import Login from './pages/Login.jsx';
import TeacherApply from './pages/TeacherApply.jsx';
import Dashboard from './pages/student/Dashboard.jsx';
import Catalog from './pages/student/Catalog.jsx';
import CourseDetail from './pages/student/CourseDetail.jsx';
import LessonPage from './pages/student/LessonPage.jsx';
import News from './pages/student/News.jsx';
import NewsDetail from './pages/student/NewsDetail.jsx';
import Enrolled from './pages/student/Enrolled.jsx';
import Sessions from './pages/student/Sessions.jsx';
import RequestCourse from './pages/student/RequestCourse.jsx';
import Subscribe from './pages/student/Subscribe.jsx';
import Rewards from './pages/student/Rewards.jsx';
import Assignment from './pages/student/Assignment.jsx';
import SelfEvals from './pages/student/SelfEvals.jsx';
import SelfEvalView from './pages/student/SelfEvalView.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import Payments from './pages/admin/Payments.jsx';
import Bookings from './pages/admin/Bookings.jsx';
import CourseRequests from './pages/admin/CourseRequests.jsx';
import TeacherApplications from './pages/admin/TeacherApplications.jsx';
import CourseManager from './pages/admin/CourseManager.jsx';
import Settings from './pages/admin/Settings.jsx';
import Users from './pages/admin/Users.jsx';
import CloudinaryAccounts from './pages/admin/CloudinaryAccounts.jsx';
import Promos from './pages/admin/Promos.jsx';
import TelegramBot from './pages/admin/TelegramBot.jsx';
import AppUpdates from './pages/admin/AppUpdates.jsx';
import Assignments from './pages/admin/Assignments.jsx';
import AdminSelfEvals from './pages/admin/SelfEvals.jsx';
import AdminNews from './pages/admin/News.jsx';
import AdminGifts from './pages/admin/Gifts.jsx';
import LessonEditor from './pages/admin/LessonEditor.jsx';

// While the saved login is being read: a placeholder page, never a blank "Loading…" screen
function Loading() {
  return <PageSkeleton />;
}

/** Pages that need an account (anything to do with payments or personal data). */
function RequireLogin({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

/** Admin pages: role is checked from the server on every load (see api.js › AuthProvider). */
function RequireAdmin({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role !== 'admin') return <Navigate to="/" replace />;
  return children;
}

function Home() {
  const { user } = useAuth();
  // Signed in before (a login is saved) but the account is not confirmed yet: show the dashboard straight away from the saved copy
  if (user === undefined) return getToken() ? <Dashboard /> : <Loading />;
  if (!user) return <Navigate to="/catalog" replace />;            // guests start at the catalog (free courses)
  if (user.role === 'admin') return <Navigate to="/admin" replace />;
  return <Dashboard />;
}

export default function App() {
  const location = useLocation();
  return (
    <>
    <BackButtonHandler />
    <ErrorBoundary resetKey={location.pathname}>
    <Routes>
      <Route path="/login" element={<Login />} />

      {/* Student portal — some pages are public (catalog, free courses, teacher application) */}
      <Route element={<Layout portal="student" />}>
        <Route index element={<Home />} />
        <Route path="catalog" element={<Catalog />} />
        <Route path="courses/:slug" element={<CourseDetail />} />
        <Route path="courses/:slug/lessons/:lessonId" element={<LessonPage />} />
        <Route path="news" element={<News />} />
        <Route path="news/:id" element={<NewsDetail />} />
        <Route path="teach" element={<TeacherApply />} />
        <Route path="subscribe" element={<Subscribe />} />
        <Route path="enrolled" element={<RequireLogin><Enrolled /></RequireLogin>} />
        <Route path="sessions" element={<RequireLogin><Sessions /></RequireLogin>} />
        <Route path="request" element={<RequireLogin><RequestCourse /></RequireLogin>} />
        <Route path="rewards" element={<RequireLogin><Rewards /></RequireLogin>} />
        <Route path="assignment" element={<RequireLogin><Assignment /></RequireLogin>} />
        <Route path="self-evals" element={<RequireLogin><SelfEvals /></RequireLogin>} />
        <Route path="self-evals/:id" element={<RequireLogin><SelfEvalView /></RequireLogin>} />
      </Route>

      {/* Admin portal */}
      <Route path="admin" element={<RequireAdmin><Layout portal="admin" /></RequireAdmin>}>
        <Route index element={<AdminDashboard />} />
        <Route path="payments" element={<Payments />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="requests" element={<CourseRequests />} />
        <Route path="teachers" element={<TeacherApplications />} />
        <Route path="courses" element={<CourseManager />} />
        <Route path="settings" element={<Settings />} />
        <Route path="users" element={<Users />} />
        <Route path="cloudinary" element={<CloudinaryAccounts />} />
        <Route path="promos" element={<Promos />} />
        <Route path="telegram" element={<TelegramBot />} />
        <Route path="app-updates" element={<AppUpdates />} />
        <Route path="assignments" element={<Assignments />} />
        <Route path="self-evals" element={<AdminSelfEvals />} />
        <Route path="news" element={<AdminNews />} />
        <Route path="gifts" element={<AdminGifts />} />
        <Route path="lessons/:id/edit" element={<LessonEditor />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </ErrorBoundary>
    </>
  );
}
