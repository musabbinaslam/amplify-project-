import React, { Suspense, lazy, useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { ErrorBoundary } from 'react-error-boundary';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import PageLoader from './components/ui/PageLoader';
import ErrorFallback from './components/ui/ErrorFallback';
import UpdateBanner from './components/ui/UpdateBanner';

const AppShell = lazy(() => import('./components/layout/AppShell'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
const SignupPage = lazy(() => import('./pages/SignupPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const TermsGatewayModal = lazy(() => import('./components/modals/TermsGatewayModal'));
const DialerOverlay = lazy(() => import('./components/ui/DialerOverlay'));

let authStoreModule = null;
let firebaseModule = null;

async function loadAuthModules() {
  if (authStoreModule && firebaseModule) {
    return { authStoreModule, firebaseModule };
  }
  const [auth, firebase] = await Promise.all([
    import('./store/authStore'),
    import('./config/firebase'),
  ]);
  authStoreModule = auth;
  firebaseModule = firebase;
  return { authStoreModule, firebaseModule };
}

const WelcomePage = lazy(() => import('./pages/WelcomePage'));
const TakeCallsPage = lazy(() => import('./pages/TakeCallsPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const CallLogsPage = lazy(() => import('./pages/CallLogsPage'));
const AITrainingPage = lazy(() => import('./pages/AITrainingPage'));
const BillingPage = lazy(() => import('./pages/BillingPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const SupportPage = lazy(() => import('./pages/SupportPage'));
const SupportHubPage = lazy(() => import('./pages/SupportHubPage'));
const SupportDeskPage = lazy(() => import('./pages/SupportDeskPage'));
const SupportAnalyticsPage = lazy(() => import('./pages/SupportAnalyticsPage'));
const SupportChatPopup = lazy(() => import('./components/support/SupportChatPopup'));

const ScriptPage = lazy(() => import('./pages/ScriptPage'));
const NotesPage = lazy(() => import('./pages/NotesPage'));
const TermsPage = lazy(() => import('./pages/TermsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const ReferralProgramPage = lazy(() => import('./pages/ReferralProgramPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const AdminHubPage = lazy(() => import('./pages/admin/AdminHubPage'));
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage'));
const AdminLiveOpsPage = lazy(() => import('./pages/admin/AdminLiveOpsPage'));
const AdminCallTracePage = lazy(() => import('./pages/admin/AdminCallTracePage'));
const AdminEmailCampaignsPage = lazy(() => import('./pages/admin/AdminEmailCampaignsPage'));
const AdminMedicareRetargetPage = lazy(() => import('./pages/admin/AdminMedicareRetargetPage'));
const AdminMedicareRetargetComposePage = lazy(() => import('./pages/admin/AdminMedicareRetargetComposePage'));
const AdminCallContestsPage = lazy(() => import('./pages/admin/AdminCallContestsPage'));
const AdminAgentsPage = lazy(() => import('./pages/admin/AdminAgentsPage'));
const AdminCampaignsPage = lazy(() => import('./pages/admin/AdminCampaignsPage'));
const AdminPhoneRoutingPage = lazy(() => import('./pages/admin/AdminPhoneRoutingPage'));
const AdminAgenciesPage = lazy(() => import('./pages/admin/AdminAgenciesPage'));
const AdminManagersPage = lazy(() => import('./pages/admin/AdminManagersPage'));
const AdminTeamsOpsPage = lazy(() => import('./pages/admin/AdminTeamsOpsPage'));
const AdminAITrainingPage = lazy(() => import('./pages/admin/AdminAITrainingPage'));
const AdminAiFlagsPage = lazy(() => import('./pages/admin/AdminAiFlagsPage'));
const AdminQaRulesPage = lazy(() => import('./pages/admin/AdminQaRulesPage'));
const AdminNotificationSettingsPage = lazy(() => import('./pages/admin/AdminNotificationSettingsPage'));
const AdminSuspiciousPage = lazy(() => import('./pages/admin/AdminSuspiciousPage'));
const AdminExportPage = lazy(() => import('./pages/admin/AdminExportPage'));

const QaDashboardPage = lazy(() => import('./pages/QaDashboardPage'));
const QaAITrainingPage = lazy(() => import('./pages/QaAITrainingPage'));
const QaReviewPage = lazy(() => import('./pages/QaReviewPage'));

const TeamDashboardPage = lazy(() => import('./pages/TeamDashboardPage'));
const AgencyDashboardPage = lazy(() => import('./pages/AgencyDashboardPage'));


const ProtectedRouteInner = ({ useAuthStore, auth }) => {
  const location = useLocation();
  const token = useAuthStore((s) => s.token);
  const loading = useAuthStore((s) => s.loading);
  const hasFirebaseSession = Boolean(auth?.currentUser);
  
  if (loading) return <PageLoader fullScreen />;
  if (!token || !hasFirebaseSession) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  
  return (
    <Suspense fallback={<PageLoader fullScreen />}>
      <TermsGatewayModal />
      <AppShell />
    </Suspense>
  );
};

const ProtectedRoute = () => {
  const [modules, setModules] = useState(null);

  useEffect(() => {
    loadAuthModules().then(({ authStoreModule, firebaseModule }) => {
      setModules({ 
        useAuthStore: authStoreModule.default, 
        auth: firebaseModule.auth 
      });
    });
  }, []);

  if (!modules) return <PageLoader fullScreen />;
  
  return <ProtectedRouteInner useAuthStore={modules.useAuthStore} auth={modules.auth} />;
};

const GuestRouteInner = ({ useAuthStore, auth, children }) => {
  const location = useLocation();
  const token = useAuthStore((s) => s.token);
  const loading = useAuthStore((s) => s.loading);
  const onboardingCompleted = useAuthStore((s) => s.user?.onboardingCompleted);
  const hasFirebaseSession = Boolean(auth?.currentUser);
  
  if (loading) return <PageLoader fullScreen />;
  if (token && hasFirebaseSession) {
    if (onboardingCompleted === false) {
      return <Navigate to="/signup" replace />;
    }
    const fromPath = location.state?.from?.pathname;
    const fromSearch = location.state?.from?.search || '';
    const destination = fromPath ? `${fromPath}${fromSearch}` : '/app';
    return <Navigate to={destination} replace />;
  }
  
  return children;
};

const GuestRoute = ({ children }) => {
  const [modules, setModules] = useState(null);

  useEffect(() => {
    loadAuthModules().then(({ authStoreModule, firebaseModule }) => {
      setModules({ 
        useAuthStore: authStoreModule.default, 
        auth: firebaseModule.auth 
      });
    });
  }, []);

  if (!modules) return <PageLoader fullScreen />;
  
  return <GuestRouteInner useAuthStore={modules.useAuthStore} auth={modules.auth}>{children}</GuestRouteInner>;
};


const QaOnlyInner = ({ useAuthStore, children }) => {
  const role = useAuthStore((s) => s.user?.role);
  if (role !== 'admin' && role !== 'qa') return <Navigate to="/app" replace />;
  return children;
};

const QaOnly = ({ children }) => {
  const [useAuthStore, setAuthStore] = useState(null);
  
  useEffect(() => {
    loadAuthModules().then(({ authStoreModule }) => {
      setAuthStore(() => authStoreModule.default);
    });
  }, []);
  
  if (!useAuthStore) return <PageLoader fullScreen />;
  return <QaOnlyInner useAuthStore={useAuthStore}>{children}</QaOnlyInner>;
};

const AdminOnlyInner = ({ useAuthStore, children }) => {
  const role = useAuthStore((s) => s.user?.role);
  if (role !== 'admin') return <Navigate to="/app" replace />;
  return children;
};

const AdminOnly = ({ children }) => {
  const [useAuthStore, setAuthStore] = useState(null);
  
  useEffect(() => {
    loadAuthModules().then(({ authStoreModule }) => {
      setAuthStore(() => authStoreModule.default);
    });
  }, []);
  
  if (!useAuthStore) return <PageLoader fullScreen />;
  return <AdminOnlyInner useAuthStore={useAuthStore}>{children}</AdminOnlyInner>;
};

const AgencyAdminOnlyInner = ({ useAuthStore, isAgencyAdminUser, children }) => {
  const user = useAuthStore((s) => s.user);
  if (!isAgencyAdminUser(user)) {
    return <Navigate to="/app" replace />;
  }
  return children;
};

const AgencyAdminOnly = ({ children }) => {
  const [useAuthStore, setAuthStore] = useState(null);
  const [isAgencyAdminUser, setIsAgencyAdminUser] = useState(null);
  
  useEffect(() => {
    Promise.all([
      loadAuthModules(),
      import('./utils/authRoles'),
    ]).then(([{ authStoreModule }, authRolesModule]) => {
      setAuthStore(() => authStoreModule.default);
      setIsAgencyAdminUser(() => authRolesModule.isAgencyAdminUser);
    });
  }, []);
  
  if (!useAuthStore || !isAgencyAdminUser) return <PageLoader fullScreen />;
  return <AgencyAdminOnlyInner useAuthStore={useAuthStore} isAgencyAdminUser={isAgencyAdminUser}>{children}</AgencyAdminOnlyInner>;
};

const ManagerOnlyInner = ({ useAuthStore, children }) => {
  const role = useAuthStore((s) => s.user?.role);
  if (role !== 'admin' && role !== 'manager') {
    return <Navigate to="/app" replace />;
  }
  return children;
};

const ManagerOnly = ({ children }) => {
  const [useAuthStore, setAuthStore] = useState(null);
  
  useEffect(() => {
    loadAuthModules().then(({ authStoreModule }) => {
      setAuthStore(() => authStoreModule.default);
    });
  }, []);
  
  if (!useAuthStore) return <PageLoader fullScreen />;
  return <ManagerOnlyInner useAuthStore={useAuthStore}>{children}</ManagerOnlyInner>;
};


const SupportStaffOnlyInner = ({ useAuthStore, isSupportStaffUser, children }) => {
  const user = useAuthStore((s) => s.user);
  if (!isSupportStaffUser(user)) return <Navigate to="/app" replace />;
  return children;
};

const SupportStaffOnly = ({ children }) => {
  const [useAuthStore, setAuthStore] = useState(null);
  const [isSupportStaffUser, setIsSupportStaffUser] = useState(null);

  useEffect(() => {
    Promise.all([
      loadAuthModules(),
      import('./utils/authRoles'),
    ]).then(([{ authStoreModule }, authRolesModule]) => {
      setAuthStore(() => authStoreModule.default);
      setIsSupportStaffUser(() => authRolesModule.isSupportStaffUser);
    });
  }, []);

  if (!useAuthStore || !isSupportStaffUser) return <PageLoader fullScreen />;
  return (
    <SupportStaffOnlyInner
      useAuthStore={useAuthStore}
      isSupportStaffUser={isSupportStaffUser}
    >
      {children}
    </SupportStaffOnlyInner>
  );
};

const AppIndexInner = ({ useAuthStore }) => {
  const role = useAuthStore((s) => s.user?.role);
  if (role === 'support') return <Navigate to="/app/support-desk/analytics" replace />;
  return (
    <Suspense fallback={<PageLoader />}>
      <WelcomePage />
    </Suspense>
  );
};

const AppIndex = () => {
  const [useAuthStore, setAuthStore] = useState(null);

  useEffect(() => {
    loadAuthModules().then(({ authStoreModule }) => {
      setAuthStore(() => authStoreModule.default);
    });
  }, []);

  if (!useAuthStore) return <PageLoader fullScreen />;
  return <AppIndexInner useAuthStore={useAuthStore} />;
};

/** Tiny redirect: /r/AGENT-XXXXXX → /signup?ref=AGENT-XXXXXX */
const ReferralRedirect = () => {
  const { code } = useParams();
  return <Navigate to={`/signup?ref=${encodeURIComponent(code || '')}`} replace />;
};

/** Tiny redirect: /join/AGENCY-XXXXXX → /signup?agency=AGENCY-XXXXXX */
const AgencyJoinRedirect = () => {
  const { code } = useParams();
  return <Navigate to={`/signup?agency=${encodeURIComponent(code || '')}`} replace />;
};

/** Redirect legacy /admin/ops/agencies/:id → ?selected= */
const OpsAgencyRedirect = () => {
  const { agencyId } = useParams();
  return (
    <Navigate
      to={agencyId
        ? `/app/admin/agencies?selected=${encodeURIComponent(agencyId)}&tab=overview`
        : '/app/admin/agencies'}
      replace
    />
  );
};

/** Redirect legacy /admin/ops/teams/:uid → ?selected= */
const OpsTeamRedirect = () => {
  const { managerUid } = useParams();
  return (
    <Navigate
      to={`/app/admin/ops/teams?selected=${encodeURIComponent(managerUid || '')}`}
      replace
    />
  );
};

/** Redirect Firebase default /__/auth/action links to in-app handlers */
const FirebaseAuthActionRedirect = () => {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode');
  const oobCode = params.get('oobCode');
  if (mode === 'resetPassword' && oobCode) {
    return <Navigate to={`/reset-password?oobCode=${encodeURIComponent(oobCode)}`} replace />;
  }
  return <Navigate to="/login" replace />;
};

const AnimatedRoutes = () => {
  return (
    <>
      <Suspense fallback={null}>
        <DialerOverlay />
      </Suspense>
      <Suspense fallback={null}>
        <SupportChatPopup />
      </Suspense>
      <Routes>
        {/* Public landing page */}
        <Route path="/" element={
          <Suspense fallback={<PageLoader />}><LandingPage /></Suspense>
        } />

        <Route path="/signup" element={
          <Suspense fallback={<PageLoader />}><SignupPage /></Suspense>
        } />
        <Route path="/signup/agent" element={
          <Suspense fallback={<PageLoader />}><SignupPage /></Suspense>
        } />
        <Route path="/signup/agency" element={
          <Suspense fallback={<PageLoader />}><SignupPage /></Suspense>
        } />
        <Route path="/signup/join" element={
          <Suspense fallback={<PageLoader />}><SignupPage /></Suspense>
        } />
        <Route path="/login" element={
          <GuestRoute>
            <Suspense fallback={<PageLoader />}><LoginPage /></Suspense>
          </GuestRoute>
        } />
        <Route path="/forgot-password" element={
          <GuestRoute>
            <Suspense fallback={<PageLoader />}><ForgotPasswordPage /></Suspense>
          </GuestRoute>
        } />
        <Route path="/reset-password" element={
          <Suspense fallback={<PageLoader />}><ResetPasswordPage /></Suspense>
        } />
        <Route path="/__/auth/action" element={<FirebaseAuthActionRedirect />} />

        {/* Short referral redirect: /r/AGENT-XXXXXX → /signup?ref=AGENT-XXXXXX */}
        <Route path="/r/:code" element={<ReferralRedirect />} />
        {/* Agency invite short link: /join/AGENCY-XXXXXX → /signup?agency=… */}
        <Route path="/join/:code" element={<AgencyJoinRedirect />} />

        {/* Public Terms and Privacy */}
        <Route path="/terms" element={<Suspense fallback={<PageLoader />}><TermsPage /></Suspense>} />
        <Route path="/privacy" element={<Suspense fallback={<PageLoader />}><TermsPage /></Suspense>} />
        {/* Direct redirects */}
        <Route path="/calls" element={<Navigate to="/app/call-logs" replace />} />
        <Route path="/call-logs" element={<Navigate to="/app/call-logs" replace />} />

        {/* Authenticated app under /app */}
        <Route path="/app" element={<ProtectedRoute />}>
          <Route index element={<AppIndex />} />
          <Route path="take-calls" element={
            <Suspense fallback={<PageLoader />}><TakeCallsPage /></Suspense>
          } />
          <Route path="dashboard" element={
            <Suspense fallback={<PageLoader />}><DashboardPage /></Suspense>
          } />
          <Route path="leaderboard" element={
            <Suspense fallback={<PageLoader />}><LeaderboardPage /></Suspense>
          } />
          <Route path="call-logs" element={
            <Suspense fallback={<PageLoader />}><CallLogsPage /></Suspense>
          } />
          <Route path="ai-training" element={
            <Suspense fallback={<PageLoader />}><AITrainingPage /></Suspense>
          } />
          <Route path="script" element={
            <Suspense fallback={<PageLoader />}><ScriptPage /></Suspense>
          } />
          <Route path="notes" element={
            <Suspense fallback={<PageLoader />}><NotesPage /></Suspense>
          } />
          <Route path="billing" element={
            <Suspense fallback={<PageLoader />}><BillingPage /></Suspense>
          } />
          <Route path="profile" element={
            <Suspense fallback={<PageLoader />}><ProfilePage /></Suspense>
          } />
          <Route path="support/*" element={
            <Suspense fallback={<PageLoader />}><SupportPage /></Suspense>
          } />
          <Route path="support-desk" element={
            <SupportStaffOnly>
              <Suspense fallback={<PageLoader />}><SupportHubPage /></Suspense>
            </SupportStaffOnly>
          } />
          <Route path="support-desk/inbox" element={
            <SupportStaffOnly>
              <Suspense fallback={<PageLoader />}><SupportDeskPage /></Suspense>
            </SupportStaffOnly>
          } />
          <Route path="support-desk/analytics" element={
            <SupportStaffOnly>
              <Suspense fallback={<PageLoader />}><SupportAnalyticsPage /></Suspense>
            </SupportStaffOnly>
          } />
          <Route path="settings" element={
            <Suspense fallback={<PageLoader />}><SettingsPage /></Suspense>
          } />
          <Route path="referral-program" element={
            <Suspense fallback={<PageLoader />}><ReferralProgramPage /></Suspense>
          } />
          <Route path="admin" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminHubPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/analytics" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminAnalyticsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/export" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminExportPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/live-ops" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminLiveOpsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/call-trace" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminCallTracePage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/email-campaigns" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminEmailCampaignsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/email-campaigns/medicare-retarget" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminMedicareRetargetPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/email-campaigns/medicare-retarget/compose" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminMedicareRetargetComposePage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/medicare-retarget" element={<Navigate to="/app/admin/email-campaigns/medicare-retarget" replace />} />
          <Route path="admin/call-contests" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminCallContestsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/agents" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminAgentsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/campaigns" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminCampaignsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/phone-routing" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminPhoneRoutingPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/agencies" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminAgenciesPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/managers" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminManagersPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/ops/agencies/:agencyId" element={<OpsAgencyRedirect />} />
          <Route path="admin/ops/teams" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminTeamsOpsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/ops/teams/:managerUid" element={<OpsTeamRedirect />} />
          <Route path="admin/ai-training" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminAITrainingPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/ai-flags" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminAiFlagsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/qa-rules" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminQaRulesPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/notifications" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminNotificationSettingsPage />
              </AdminOnly>
            </Suspense>
          } />
          <Route path="admin/suspicious" element={
            <Suspense fallback={<PageLoader />}>
              <AdminOnly>
                <AdminSuspiciousPage />
              </AdminOnly>
            </Suspense>
          } />
          
          <Route path="qa" element={
            <Suspense fallback={<PageLoader />}>
              <QaOnly>
                <QaDashboardPage />
              </QaOnly>
            </Suspense>
          } />
          <Route path="qa/ai-training" element={
            <Suspense fallback={<PageLoader />}>
              <QaOnly>
                <QaAITrainingPage />
              </QaOnly>
            </Suspense>
          } />
          <Route path="qa/review" element={
            <Suspense fallback={<PageLoader />}>
              <QaOnly>
                <QaReviewPage />
              </QaOnly>
            </Suspense>
          } />

          <Route path="agency" element={
            <Suspense fallback={<PageLoader />}>
              <AgencyAdminOnly>
                <AgencyDashboardPage />
              </AgencyAdminOnly>
            </Suspense>
          } />
          <Route path="team-dashboard" element={
            <Suspense fallback={<PageLoader />}>
              <ManagerOnly>
                <TeamDashboardPage />
              </ManagerOnly>
            </Suspense>
          } />

          <Route path="*" element={<div><h2 style={{color: 'white'}}>404 Not Found</h2></div>} />
        </Route>
        {/* Top-level catch-all redirect to /app */}
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </>
  );
};

function App() {
  return (
    <Router>
      <ErrorBoundary FallbackComponent={ErrorFallback}>
        <AnimatedRoutes />
        <UpdateBanner />
        <Analytics />
        <SpeedInsights />
      </ErrorBoundary>
    </Router>
  );
}

export default App;
