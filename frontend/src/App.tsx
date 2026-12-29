import { BrowserRouter as Router, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import './App.scss';

import ScrollToTop from '@/lib/ScrollToTop';
import LandingPage from '@features/landing/LandingPage';
import AppView from '@/features/app/AppView';
import { ProtectedRoute } from '@/features/auth/components/ProtectedRoute';
import Home from '@features/app/pages/Home';
import AuthCallback from '@features/auth/pages/AuthCallback';
import { RequireReviewAccess } from '@features/app/components/RequireReviewAccess';
import { ConversationsProvider } from '@features/messages/hooks/useConversations';
import { NotificationsProvider } from '@features/notifications/hooks/useNotifications';
import { PreviewProvider } from '@/lib/previewContext';
import { ErrorBoundary } from '@/components/ErrorBoundary/ErrorBoundary';
import { ScheduleRedirect } from '@features/schedule/components/ScheduleRedirect';
// Last: earlier, the bundler splits a helper out of the entry into one more file for every visitor.
import { PageScrollBar } from '@features/scrollbar/PageScrollBar';

// Every /app page except Home is code-split with React.lazy, so the entry
// chunk every visitor downloads holds the shell, the landing page and the
// first screen after sign-in, nothing more. The pages render under the
// single shared <Suspense> boundary in AppView (wrapping its route Outlet),
// so the shell keeps rendering while a chunk loads. Do NOT lazy the
// RequireReviewAccess guard itself — only the two routes it wraps.
const MyClasses = lazy(() => import('@features/app/pages/MyClasses'));
const Dashboard = lazy(() => import('@features/app/pages/Dashboard'));
const Modules = lazy(() => import('@features/app/pages/Modules'));
const TAManagement = lazy(() => import('@features/app/pages/TAManagement'));
const TAMeetings = lazy(() => import('@features/app/pages/TAMeetings'));
const BrowseProjects = lazy(() => import('@features/app/pages/BrowseProjects'));
const MyProject = lazy(() => import('@features/app/pages/MyProject'));
const Assignments = lazy(() => import('@features/app/pages/Assignments'));
const Messages = lazy(() => import('@features/messages/pages/Messages'));
const Projects = lazy(() => import('@features/app/pages/Projects'));
const Roster = lazy(() => import('@features/app/pages/Roster'));
// TAReview and Modules share the TSR viewer (components/TSRS/viewer, which both import statically):
// loading only one of them lazily would leave it in the main chunk via the other.
const TAReview = lazy(() => import('@features/app/pages/TAReview'));
const FinalReviews = lazy(() => import('@features/app/pages/FinalReviews'));
const FinalReviewDetail = lazy(() => import('@features/app/pages/FinalReviewDetail'));
const FeedbackViewPage = lazy(() => import('@features/app/pages/FeedbackViewPage'));
const ProjectDetails = lazy(() => import('@features/app/pages/ProjectDetails'));
const ScrumBoardPage = lazy(() => import('@features/scrum/pages/ScrumBoardPage'));
// A team's document, and the address a link that knows only the document opens it by.
const DocumentPage = lazy(() => import('@features/documents/pages/DocumentPage'));
const DocumentRedirect = lazy(() => import('@features/documents/pages/DocumentRedirect'));
const FormBuilderPage = lazy(() => import('@features/forms/pages/FormBuilderPage'));
// Who submitted a custom assignment, and what.
const CustomResponsesPage = lazy(() => import('@features/forms/pages/CustomResponsesPage'));
const ReviewGuidePage = lazy(() => import('@features/forms/pages/ReviewGuidePage'));
const AnalyticsPage = lazy(() => import('@features/analytics/pages/AnalyticsPage'));
const PersonPage = lazy(() => import('@features/people/pages/PersonPage'));
const CreateProject = lazy(() => import('@features/app/pages/CreateProject'));
// Assign is Staffing's sibling in the same folder/pattern — same size
// profile, fully isolated component subtree (no other route imports it).
const Assign = lazy(() => import('@features/app/components/Project/Assign/Assign'));
const Staffing = lazy(() => import('@features/app/components/Project/Assign/Staffing'));
// AssignmentDetail pulls in TSRS.tsx (the pie via ContributionsTab),
// InterestForm, and FeedbackForm depending on assignment type — the
// heaviest single leaf in the app after FinalReviewDetail.
const AssignmentDetail = lazy(() => import('@features/app/pages/AssignmentDetail'));
// A link to Settings, such as an email's "Email settings": Home, with Settings open on that section.
// Lazy, so the shell is already listening when it asks (see SettingsRedirect).
const SettingsRedirect = lazy(() => import('@features/app/components/Settings/SettingsRedirect'));
// Where a chat service returns the browser after a team's install screen: it finishes the install and
// goes to the team's page.
const ChatCallback = lazy(() => import('@features/chat/ChatCallback'));
// The Help Center, with its guides and the scenes they are drawn with.
const HelpCenterPage = lazy(() => import('@features/help/pages/HelpCenterPage'));
// Auth pages share the animated gradient background (GradientBackGroundWrapper), so
// they load on demand under their own <Suspense> in the routes below.
const Login = lazy(() => import('@features/auth/pages/Login'));
const AuthConfirm = lazy(() => import('@features/auth/pages/AuthConfirm'));
const SignUpOrchestrator = lazy(() => import('@features/auth/pages/SignUpOrchestrator'));
const RoleSelection = lazy(() => import('@features/auth/pages/RoleSelection'));
const CompleteProfile = lazy(() => import('@features/auth/pages/CompleteProfile'));
const ForgetPassword = lazy(() => import('@features/auth/pages/ForgotPassword'));
const VerifyResetPassword = lazy(() => import('@features/auth/pages/VerifyResetPassword'));
const ResetPassword = lazy(() => import('@features/auth/pages/ResetPassword'));
// The page an unsubscribe link in an email opens (signed out).
const Unsubscribe = lazy(() => import('@features/auth/pages/Unsubscribe'));
// Where a connected app's sign-in (Supabase's OAuth server) asks the student to allow it.
const OAuthConsent = lazy(() => import('@features/auth/pages/OAuthConsent'));
// The issue form previews its text with MarkdownText, so an eager ContactPage put the
// Markdown renderer in the entry chunk every visitor downloads.
const ContactPage = lazy(() => import('@features/landing/ContactPage'));
const ShowcasePage = lazy(() => import('@features/landing/showcase/ShowcasePage'));
// An address the app does not have: inside the shell under /app, a public page everywhere else.
const NotFound = lazy(() => import('@features/notFound/NotFound'));
const NotFoundPage = lazy(() => import('@features/notFound/NotFoundPage'));

function App() {
  return (
    <ErrorBoundary>
      <Router>
        <ScrollToTop />
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route element={<Suspense fallback={null}><Outlet /></Suspense>}>
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/projects" element={<ShowcasePage />} />
            <Route path="/projects/:slug" element={<ShowcasePage />} />
            <Route path="/login" element={<Login />} />
            <Route path="/auth/confirm" element={<AuthConfirm />} />
            <Route path="/studentsignup" element={<SignUpOrchestrator />} />
            <Route path="/instructorsignup" element={<SignUpOrchestrator />} />
            <Route path="/select" element={<RoleSelection />} />
            <Route path="/complete-profile" element={<CompleteProfile />} />
            <Route path="/forgot-password" element={<ForgetPassword />} />
            <Route path="/verify-reset-password" element={<VerifyResetPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/unsubscribe" element={<Unsubscribe />} />
            <Route path="/oauth/consent" element={<OAuthConsent />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* App routes with persistent sidebar (protected: requires auth).
              ConversationsProvider lives here so the unread badge in the
              sidebar (and the tab title) update even when the user isn't
              on /app/messages. */}
          <Route path="/app" element={<ProtectedRoute />}>
            <Route element={
              <PreviewProvider>
                <ConversationsProvider>
                  <NotificationsProvider>
                    <AppView />
                  </NotificationsProvider>
                </ConversationsProvider>
              </PreviewProvider>
            }>
              <Route index element={<Navigate to="/app/home" replace />} />
              <Route path="home" element={<Home />} />
              {/* The week moved onto Home: an old link keeps its ?day=. */}
              <Route path="schedule" element={<ScheduleRedirect />} />
              <Route path="messages" element={<Messages />} />
              <Route path="messages/compose" element={<Messages />} />
              <Route path="messages/:conversationId" element={<Messages />} />
              <Route path="my-classes" element={<MyClasses />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="projects" element={<Projects />} />
              <Route path="projects/:projectId" element={<ProjectDetails />} />
              <Route path="projects/:projectId/board" element={<ScrumBoardPage />} />
              <Route path="projects/:projectId/documents/:documentId" element={<DocumentPage />} />
              <Route path="documents/:documentId" element={<DocumentRedirect />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="people/:userId" element={<PersonPage />} />
              <Route path="roster" element={<Roster />} />
              {/* One page, so going from all TSRs to one and back keeps what it holds. */}
              <Route path="modules" element={<Modules />} />
              <Route path="modules/tsr/:assignmentId" element={<Modules />} />
              <Route path="modules/feedback/:assignmentId" element={<FeedbackViewPage />} />
              <Route path="modules/custom/:assignmentId" element={<CustomResponsesPage />} />
              <Route path="forms/review" element={<FormBuilderPage />} />
              <Route path="forms/project" element={<FormBuilderPage use="project_description" />} />
              <Route path="forms/assignment/:assignmentId" element={<FormBuilderPage use="assignment" />} />
              <Route path="review-guide" element={<ReviewGuidePage />} />
              <Route path="ta-management" element={<TAManagement />} />
              <Route path="ta-meetings" element={<TAMeetings />} />
              <Route path="ta-review" element={<TAReview />} />
              <Route element={<RequireReviewAccess />}>
                <Route path="ta-review/final-reviews" element={<FinalReviews />} />
                <Route path="ta-review/final-reviews/:projectId" element={<FinalReviewDetail />} />
              </Route>
              <Route path="ta-review/:assignmentId" element={<TAReview />} />
              <Route path="create-project" element={<CreateProject />} />
              <Route path="assign-projects" element={<Assign />} />
              <Route path="staff-projects" element={<Staffing />} />
              <Route path="browse-projects" element={<BrowseProjects />} />
              <Route path="my-project" element={<MyProject />} />
              <Route path="assignments" element={<Assignments />} />
              <Route path="assignments/:assignmentId" element={<AssignmentDetail />} />
              <Route path="settings/:section?" element={<SettingsRedirect />} />
              <Route path="discord/callback" element={<ChatCallback provider="discord" />} />
              <Route path="help-center/:guideId?" element={<HelpCenterPage />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Route>
        </Routes>
        {/* After the pages: a public page's header has the bar's layer, and would be drawn over it. */}
        <PageScrollBar />
      </Router>
    </ErrorBoundary>
  );
}

export default App;
