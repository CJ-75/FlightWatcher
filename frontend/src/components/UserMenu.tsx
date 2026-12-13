import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  getCurrentSession,
  getCurrentUser,
  signOut,
  onAuthStateChange,
} from '../lib/supabase';
import { migrateLocalStorageToSupabase } from '../utils/migration';
import { useI18n } from '../contexts/I18nContext';
import { LanguageSwitcher } from './LanguageSwitcher';
import { prefetchHotelBookings } from '../utils/bookingsCache';
import { isAdminAccountEmail } from '@waypop/shared';
import { useAuthSheet } from './onboarding/AuthSheetHost';
import type { User } from '@supabase/supabase-js';

interface UserProfile {
  avatar_url?: string;
  full_name?: string;
}

export function UserMenu() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { openAuthSheet } = useAuthSheet();
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!isOpen) {
      setMenuPos(null);
      return;
    }
    const place = () => {
      const btn = buttonRef.current;
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      setMenuPos({
        top: Math.round(r.bottom + 8),
        right: Math.round(window.innerWidth - r.right),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [isOpen]);

  useEffect(() => {
    void checkUser();
    
    // Écouter les changements d'authentification
    const unsubscribe = onAuthStateChange((event, session) => {
      console.log('Auth event:', event, session?.user?.email);
      
      if (event === 'SIGNED_IN' && session?.user) {
        setUser(session.user);
        void loadUserProfile(session.user.id);
        void handleMigration(session.user.id);
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setUserProfile(null);
        setMigrationStatus(null);
      } else if (event === 'TOKEN_REFRESHED' && session?.user) {
        setUser(session.user);
        void loadUserProfile(session.user.id);
      }
    });
    
    // Fermer le menu si on clique en dehors
    const handleClickOutside = (event: MouseEvent) => {
      if (
        menuRef.current &&
        buttonRef.current &&
        !menuRef.current.contains(event.target as Node) &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      if (unsubscribe) unsubscribe();
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Précharger l'image de l'avatar pour le menu
  useEffect(() => {
    if (user) {
      const avatarUrl = user.user_metadata?.avatar_url || userProfile?.avatar_url;
      if (avatarUrl) {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.src = avatarUrl;
      }
    }
  }, [user, userProfile]);

  const checkUser = async () => {
    try {
      // Session locale d’abord → chrome immédiat, sans round-trip Auth.
      const session = await getCurrentSession();
      if (session?.user) {
        setUser(session.user);
        void loadUserProfile(session.user.id);
        void handleMigration(session.user.id);
      }
      const currentUser = await getCurrentUser();
      // Never wipe a valid local session if getUser() blips after Google OAuth.
      if (currentUser) {
        setUser(currentUser);
        void loadUserProfile(currentUser.id);
        void handleMigration(currentUser.id);
      } else if (!session?.user) {
        setUser(null);
      }
    } catch (error) {
      console.error('Erreur vérification utilisateur:', error);
    }
  };

  const loadUserProfile = async (userId: string) => {
    try {
      const { getSupabaseClient } = await import('../lib/supabase');
      const supabase = await getSupabaseClient();
      if (!supabase) return;
      
      const { data } = await supabase
        .from('user_profiles')
        .select('avatar_url, full_name, email')
        .eq('id', userId)
        .single();
      
      if (data) {
        setUserProfile(data);
      }
    } catch (error) {
      console.error('Erreur chargement profil:', error);
    }
  };

  const handleMigration = async (userId: string) => {
    try {
      const result = await migrateLocalStorageToSupabase(userId);
      
      if (result.success && (result.searchesMigrated > 0 || result.favoritesMigrated > 0)) {
        setMigrationStatus(
          t('auth.migration.success', { 
            searches: result.searchesMigrated, 
            favorites: result.favoritesMigrated 
          })
        );
        setTimeout(() => setMigrationStatus(null), 5000);
      }
    } catch (error) {
      console.error('Erreur migration:', error);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const { error } = await signOut();
      if (error) console.error('Erreur déconnexion:', error);
    } catch (e) {
      console.error('Erreur déconnexion:', e);
    } finally {
      // Always leave the session in the UI — local storage is already cleared.
      setUser(null);
      setUserProfile(null);
      setMigrationStatus(null);
      setIsOpen(false);
      setSigningOut(false);
      navigate('/login', { replace: true });
    }
  };

  const handleSignIn = () => {
    setSigningIn(true);
    openAuthSheet({
      trigger: 'already_account',
      onAuthenticated: () => setSigningIn(false),
    });
    setSigningIn(false);
  };

  if (user) {
    const avatarUrl = user.user_metadata?.avatar_url || userProfile?.avatar_url;
    const displayName = user.user_metadata?.full_name || userProfile?.full_name || user.email?.split('@')[0] || 'User';
    const initials = displayName.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2) || user.email?.charAt(0).toUpperCase() || 'U';

    return (
      <div className="relative flex items-center gap-2">
        <LanguageSwitcher />

        <button
          ref={buttonRef}
          onClick={() => {
            const next = !isOpen
            setIsOpen(next)
            if (next && user) prefetchHotelBookings()
          }}
          type="button"
          className={`fw-avatar-btn ${isOpen ? 'fw-avatar-btn-open' : ''}`}
          aria-label={t('auth.userMenu')}
          aria-expanded={isOpen}
        >
          <span className="fw-avatar-halo" aria-hidden />
          <span className="fw-avatar-ring">
            {avatarUrl ? (
              <>
                <img
                  src={avatarUrl}
                  alt={displayName}
                  className="fw-avatar-img"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    const fallback = e.currentTarget.nextElementSibling as HTMLElement;
                    if (fallback) fallback.style.display = 'flex';
                  }}
                />
                <span className="fw-avatar-fallback" style={{ display: 'none' }}>
                  {initials}
                </span>
              </>
            ) : (
              <span className="fw-avatar-fallback">{initials}</span>
            )}
          </span>
        </button>

        {typeof document !== 'undefined' &&
          createPortal(
            <AnimatePresence>
              {isOpen && menuPos ? (
                <>
                  {/* Catch-clicks only — pas de blur (bloquait tout le menu en z sous le backdrop) */}
                  <motion.button
                    type="button"
                    aria-label="Fermer le menu"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setIsOpen(false)}
                    className="fixed inset-0 z-[200] cursor-default bg-transparent"
                  />

                  <motion.div
                    ref={menuRef}
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.96 }}
                    transition={{ type: 'spring', damping: 26, stiffness: 320 }}
                    style={{ top: menuPos.top, right: menuPos.right }}
                    className="fixed z-[210] w-72 sm:w-80 overflow-hidden rounded-3xl border border-line bg-white shadow-lift"
                  >
                <div className="bg-primary-50 p-4 border-b border-line">
                  <div className="flex items-center gap-3">
                    <div className="relative shrink-0 w-12 h-12 rounded-full border-2 border-white shadow-soft overflow-hidden bg-white">
                      {avatarUrl ? (
                        <>
                          <img
                            src={avatarUrl}
                            alt={displayName}
                            className="w-full h-full rounded-full object-cover"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const imgElement = e.currentTarget as HTMLImageElement;
                              const originalUrl = imgElement.src;
                              const urlWithoutSize = originalUrl.replace(/=s\d+-c$/, '');
                              if (urlWithoutSize !== originalUrl && !imgElement.dataset.retried) {
                                imgElement.dataset.retried = 'true';
                                imgElement.src = urlWithoutSize;
                              } else {
                                imgElement.style.display = 'none';
                                const fallback = imgElement.nextElementSibling as HTMLElement;
                                if (fallback) fallback.style.display = 'flex';
                              }
                            }}
                          />
                          <div
                            className="w-full h-full rounded-full bg-gradient-to-br from-primary-500 to-primary-600 flex items-center justify-center text-white font-bold text-base absolute inset-0"
                            style={{ display: 'none' }}
                          >
                            {initials}
                          </div>
                        </>
                      ) : (
                        <div className="w-full h-full rounded-full bg-gradient-to-br from-primary-500 to-primary-600 flex items-center justify-center text-white font-bold text-base absolute inset-0">
                          {initials}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-bold text-ink truncate">{displayName}</h3>
                      <p className="text-xs text-muted truncate mt-0.5">{user.email}</p>
                    </div>
                  </div>
                  {migrationStatus && (
                    <div className="mt-3 px-2.5 py-1.5 text-xs bg-emerald-50 text-emerald-700 rounded-xl border border-line">
                      {migrationStatus}
                    </div>
                  )}
                </div>

                <div className="p-2 space-y-1">
                  <button
                    onClick={() => {
                      setIsOpen(false)
                      navigate('/bookings')
                    }}
                    onMouseEnter={() => prefetchHotelBookings()}
                    onFocus={() => prefetchHotelBookings()}
                    type="button"
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-ink hover:bg-primary-50 transition-colors min-h-[44px]"
                  >
                    <svg className="w-5 h-5 shrink-0 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                    </svg>
                    <span>Mes réservations</span>
                  </button>

                  <button
                    onClick={() => {
                      setIsOpen(false)
                      navigate('/favoris')
                    }}
                    type="button"
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-ink hover:bg-primary-50 transition-colors min-h-[44px]"
                  >
                    <svg className="w-5 h-5 shrink-0 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                    </svg>
                    <span>{t('nav.favorites')}</span>
                  </button>

                  <button
                    onClick={() => {
                      setIsOpen(false)
                      navigate('/recherches')
                    }}
                    type="button"
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-ink hover:bg-primary-50 transition-colors min-h-[44px]"
                  >
                    <svg className="w-5 h-5 shrink-0 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
                    </svg>
                    <span>Recherches sauvegardées</span>
                  </button>

                  <button
                    onClick={() => {
                      setIsOpen(false)
                      navigate('/security')
                    }}
                    type="button"
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-ink hover:bg-primary-50 transition-colors min-h-[44px]"
                  >
                    <svg className="w-5 h-5 shrink-0 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    <span>{t('auth.security.title')}</span>
                  </button>

                  {isAdminAccountEmail(user.email) ? (
                    <button
                      onClick={() => {
                        setIsOpen(false)
                        navigate('/admin/login')
                      }}
                      type="button"
                      className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-ink hover:bg-primary-50 transition-colors min-h-[44px]"
                    >
                      <svg className="w-5 h-5 shrink-0 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                      </svg>
                      <span>Admin</span>
                    </button>
                  ) : null}

                  <button
                    onClick={handleSignOut}
                    disabled={signingOut}
                    type="button"
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50 min-h-[44px] active:scale-[0.98]"
                  >
                    <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                    <span>{signingOut ? t('auth.signOutProgress') : t('auth.signOut')}</span>
                  </button>
                </div>
              </motion.div>
                </>
              ) : null}
            </AnimatePresence>,
            document.body,
          )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 shrink-0">
      <LanguageSwitcher />
      <button
        ref={buttonRef}
        onClick={handleSignIn}
        disabled={signingIn}
        type="button"
        className="fw-oauth-btn"
      >
        <span className="fw-oauth-icon" aria-hidden>
          <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
        </span>
        <span className="whitespace-nowrap">
          {signingIn ? t('auth.signInProgress') : t('auth.signIn')}
        </span>
      </button>
    </div>
  );
}

