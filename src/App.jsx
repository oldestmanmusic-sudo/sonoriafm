import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import { ThemeProvider } from 'next-themes';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
import { lazy, Suspense } from 'react';
import ProtectedRoute from '@/components/ProtectedRoute';
import RedirectToLogin from '@/components/RedirectToLogin';
import Layout from '@/components/Layout';
import CorreoTrasVoto from '@/components/CorreoTrasVoto';

// Carga diferida: cada pantalla se descarga solo cuando se visita.
const Home = lazy(() => import('@/pages/Home'));
const Artists = lazy(() => import('@/pages/Artists'));
const ArtistDetail = lazy(() => import('@/pages/ArtistDetail'));
const TrackDetail = lazy(() => import('@/pages/TrackDetail'));
const Tarjeta = lazy(() => import('@/pages/Tarjeta'));
const Diploma = lazy(() => import('@/pages/Diploma'));
const EnviarCancion = lazy(() => import('@/pages/EnviarCancionAcceso'));
const SubirCancion = lazy(() => import('@/pages/SubirCancionAcceso'));
const Programming = lazy(() => import('@/pages/Programming'));
const Noticias = lazy(() => import('@/pages/Noticias'));
const ArticleDetail = lazy(() => import('@/pages/ArticleDetail'));
const SobreNosotros = lazy(() => import('@/pages/SobreNosotros'));
const Contacto = lazy(() => import('@/pages/Contacto'));
const Sugerencias = lazy(() => import('@/pages/Sugerencias'));
const Login = lazy(() => import('@/pages/Login'));
const Register = lazy(() => import('@/pages/Register'));
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('@/pages/admin/AdminDashboard'));
const AdminArticles = lazy(() => import('@/pages/admin/AdminArticles'));
const AdminArtists = lazy(() => import('@/pages/admin/AdminArtists'));
const AdminPrograms = lazy(() => import('@/pages/admin/AdminPrograms'));
const AdminTracks = lazy(() => import('@/pages/admin/AdminTracks'));
const AdminSongs = lazy(() => import('@/pages/admin/AdminSongs'));
const AdminMessages = lazy(() => import('@/pages/admin/AdminMessages'));
const AdminSuggestions = lazy(() => import('@/pages/admin/AdminSuggestions'));
const AdminSubmissions = lazy(() => import('@/pages/admin/AdminSubmissions'));
const AdminUsers = lazy(() => import('@/pages/admin/AdminUsers'));
const AdminEmision = lazy(() => import('@/pages/admin/AdminEmision'));
const AdminOyentes = lazy(() => import('@/pages/admin/AdminOyentes'));
const AdminCorreos = lazy(() => import('@/pages/admin/AdminCorreos'));
const AdminTareas = lazy(() => import('@/pages/admin/AdminTareas'));
const Cuenta = lazy(() => import('@/pages/Cuenta'));
const Donar = lazy(() => import('@/pages/Donar'));
const Baja = lazy(() => import('@/pages/Baja'));
const ThankYou = lazy(() => import('@/pages/ThankYou'));
const Promociona = lazy(() => import('@/pages/Promociona'));
const Servicios = lazy(() => import('@/pages/Servicios'));
const Legal = lazy(() => import('@/pages/Legal'));
const Privacidad = lazy(() => import('@/pages/Privacidad'));
const Cookies = lazy(() => import('@/pages/Cookies'));
const AppLogin = lazy(() => import('@/pages/AppLogin'));
const DescargaApp = lazy(() => import('@/pages/DescargaApp'));


const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        {/* Los términos se pueden leer antes de registrarse y se puede donar sin cuenta. */}
        <Route path="/terminos" element={<Legal />} />
        <Route path="/privacidad" element={<Privacidad />} />
        <Route path="/cookies" element={<Cookies />} />
        <Route path="/donar" element={<Donar />} />
        <Route path="/baja" element={<Baja />} />
        {/* Artistas y canciones se pueden ver sin cuenta: así los enlaces que comparten los artistas funcionan. */}
        <Route path="/artistas" element={<Artists />} />
        <Route path="/artistas/:id" element={<ArtistDetail />} />
        <Route path="/cancion/:id" element={<TrackDetail />} />
        <Route path="/tarjeta/:id" element={<Tarjeta />} />
        <Route path="/diploma/:id" element={<Diploma />} />
        {/* El formulario de envío es libre: el registro se pide al terminar de rellenarlo. */}
        <Route path="/envia-tu-cancion" element={<EnviarCancion />} />
        <Route path="/subir-cancion" element={<SubirCancion />} />
        {/* Las noticias son públicas: así las encuentra Google y se pueden compartir. */}
        <Route path="/noticias" element={<Noticias />} />
        <Route path="/noticias/:id" element={<ArticleDetail />} />
        {/* Programación y Sobre nosotros son informativas: públicas para que Google las indexe. */}
        <Route path="/programacion" element={<Programming />} />
        <Route path="/sobre-nosotros" element={<SobreNosotros />} />
        {/* Descarga de la app: pública, es la página que se comparte. */}
        <Route path="/app" element={<DescargaApp />} />
        {/* Promociona: pública, para que nadie tenga que registrarse antes de ver precios y pagar
            (la pasarela pide el email al comprador si no ha iniciado sesión). */}
        <Route path="/promociona-tu-musica" element={<Promociona />} />
        {/* Canciones a medida (regalos, himnos, jingles, servicios a artistas): pública. */}
        <Route path="/regala-una-cancion" element={<Servicios />} />

        {/* Votar no exige cuenta. Enviar canciones y el resto exigen iniciar sesión o registrarse. */}
        <Route element={<ProtectedRoute unauthenticatedElement={<RedirectToLogin />} />}>
          <Route path="/contacto" element={<Contacto />} />
          <Route path="/sugerencias" element={<Sugerencias />} />
          <Route path="/cuenta" element={<Cuenta />} />
        </Route>
      </Route>

      <Route path="/app-login" element={<AppLogin />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login?returnTo=/admin" replace />} />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="articulos" element={<AdminArticles />} />
          <Route path="artistas" element={<AdminArtists />} />
          <Route path="programacion" element={<AdminPrograms />} />
          <Route path="canciones" element={<AdminSongs />} />
          <Route path="historial" element={<AdminTracks />} />
          <Route path="envios" element={<AdminSubmissions />} />
          <Route path="mensajes" element={<AdminMessages />} />
          <Route path="sugerencias" element={<AdminSuggestions />} />
          <Route path="usuarios" element={<AdminUsers />} />
          <Route path="emision" element={<AdminEmision />} />
          <Route path="oyentes" element={<AdminOyentes />} />
          <Route path="correos" element={<AdminCorreos />} />
          <Route path="tareas" element={<AdminTareas />} />
        </Route>
      </Route>

      <Route path="/ThankYou" element={<ThankYou />} />

      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


function App() {

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <AuthProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <ScrollToTop />
            <Suspense fallback={null}>
              <AuthenticatedApp />
            </Suspense>
            <CorreoTrasVoto />
          </Router>
          <Toaster />
        </QueryClientProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App