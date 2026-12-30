import { APP_VERSION, canAdminister, roleLabel } from '@hp/shared';
import type { AppointmentTaskCount, MailDebugSettings } from '@hp/shared';
import {
  Bug,
  Calendar,
  CalendarClock,
  CalendarSync,
  ChevronRight,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  NotebookPen,
  Receipt,
  Building2,
  Scale,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  SlidersHorizontal,
  UserRound,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { MAIL_DEBUG_CHANGED } from '../administration/mail-debug-event';
import { api } from '../api';
import {
  TASKS_CHANGED,
  TASKS_PATH,
  TASKS_TITLE,
  badgeText,
  tasksLabel,
} from '../appointments/task-count';
import { useAuth } from '../auth/auth-context';
import { useConfirm } from '../components/confirm-dialog';
import { useConfirmLeave } from '../components/unsaved-changes';
import { Button } from '../components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog';
import { logoSrc, useBranding } from './branding';
import {
  DRAWER_QUERY,
  adminNavOpen,
  isAdminPath,
  restoreDrawerFocus,
  type AdminNavChoice,
} from './navigation';

export const SIDEBAR_STORAGE_KEY = 'hp.sidebar-collapsed';

const links = [
  { to: '/', label: 'Übersicht', icon: LayoutDashboard },
  { to: '/patienten', label: 'Patienten', icon: Users },
  { to: '/termine', label: 'Termine', icon: Calendar },
  { to: TASKS_PATH, label: TASKS_TITLE, icon: CalendarSync },
  { to: '/sitzungen', label: 'Sitzungen', icon: NotebookPen },
  { to: '/rechnungen', label: 'Rechnungen', icon: Receipt },
];

const privacyLink = {
  to: '/administration/datenschutz',
  label: 'Datenschutz',
  icon: Scale,
};

const adminGroups = [
  {
    label: 'Praxis und Gestaltung',
    links: [
      {
        to: '/administration/erscheinungsbild',
        label: 'Erscheinungsbild',
        icon: SlidersHorizontal,
      },
      { to: '/administration/praxis', label: 'Praxisdaten', icon: Building2 },
      { to: '/administration/briefpapier', label: 'Briefpapier', icon: FileText },
    ],
  },
  {
    label: 'Fachliche Vorlagen und Einstellungen',
    links: [
      { to: '/administration/vorlagen', label: 'Vorlagen', icon: FileText },
      { to: '/administration/anamnese-vorlagen', label: 'Anamnese-Vorlagen', icon: ClipboardList },
      { to: '/administration/rechnung', label: 'Rechnungseinstellungen', icon: Receipt },
      { to: '/administration/termine', label: 'Termineinstellungen', icon: Calendar },
      privacyLink,
    ],
  },
  {
    label: 'Zugänge',
    links: [{ to: '/administration/benutzer', label: 'Benutzer', icon: Shield }],
  },
  {
    label: 'Technik',
    links: [
      { to: '/administration/smtp', label: 'SMTP-Versand', icon: Mail },
      { to: '/administration/kalender', label: 'Kalender (CalDAV)', icon: CalendarClock },
      { to: '/administration/versand-debug', label: 'Versand-Debugmodus', icon: Bug },
    ],
  },
];

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, open: boolean) {
  try {
    window.localStorage.setItem(key, open ? '1' : '0');
  } catch {
    // Ohne Speicher gilt der Zustand nur für diesen Besuch.
  }
}

export function Shell() {
  const { user, logout } = useAuth();
  const confirmLeave = useConfirmLeave();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuNavigated = useRef(false);
  const [collapsed, setCollapsed] = useState(() => readFlag(SIDEBAR_STORAGE_KEY));
  const { pathname } = useLocation();
  const [adminChoice, setAdminChoice] = useState<AdminNavChoice>(null);
  const adminOpen = adminNavOpen(pathname, adminChoice);
  if (adminChoice && adminChoice.pathname !== pathname) setAdminChoice(null);
  const [debugOn, setDebugOn] = useState(false);
  const isAdmin = user ? canAdminister(user.role) : false;
  const [openTasks, setOpenTasks] = useState(0);
  const [tasksKey, setTasksKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<AppointmentTaskCount>('/api/appointment-tasks/count', { signal: controller.signal })
      .then((row) => setOpenTasks(row.count))
      .catch(() => undefined);
    return () => controller.abort();
  }, [pathname, tasksKey]);

  useEffect(() => {
    function onTasks(event: Event) {
      const count = (event as CustomEvent<number | undefined>).detail;
      if (typeof count === 'number') setOpenTasks(count);
      else setTasksKey((value) => value + 1);
    }
    window.addEventListener(TASKS_CHANGED, onTasks);
    return () => window.removeEventListener(TASKS_CHANGED, onTasks);
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    api<MailDebugSettings>('/api/admin/mail-debug', { signal: controller.signal })
      .then((row) => setDebugOn(row.enabled))
      .catch(() => setDebugOn(false));
    return () => controller.abort();
  }, [isAdmin]);

  useEffect(() => {
    function onDebug(event: Event) {
      const enabled = (event as CustomEvent<boolean>).detail;
      if (typeof enabled === 'boolean') setDebugOn(enabled);
    }
    window.addEventListener(MAIL_DEBUG_CHANGED, onDebug);
    return () => window.removeEventListener(MAIL_DEBUG_CHANGED, onDebug);
  }, []);

  useEffect(() => {
    const query = window.matchMedia(DRAWER_QUERY);
    const onChange = () => {
      if (!query.matches) setMenuOpen(false);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      writeFlag(SIDEBAR_STORAGE_KEY, next);
      return next;
    });
  }

  function toggleAdmin() {
    setAdminChoice({ pathname, open: !adminOpen });
  }

  function skipToContent(event: MouseEvent<HTMLAnchorElement>) {
    // Ohne Anker in der Adresse bleiben Verlauf und ungespeicherte Eingaben unberührt.
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  function leaveMenu() {
    menuNavigated.current = true;
    setMenuOpen(false);
  }

  function onMenuClosed(event: Event) {
    // Das Menü hat keinen Radix-Auslöser, deshalb setzen wir den Fokus selbst.
    event.preventDefault();
    restoreDrawerFocus(menuNavigated.current, {
      trigger: menuButton.current,
      content: document.getElementById('main-content'),
      asking: document.querySelector('dialog[open]') !== null,
    });
    menuNavigated.current = false;
  }

  async function onLogout() {
    const confirmed = await confirm({
      title: 'Sitzung beenden?',
      description: 'Die Abmeldung gilt für diesen Browser.',
      confirmLabel: 'Abmelden',
    });
    if (!confirmed || !(await confirmLeave())) return;
    await logout();
    toast.success('Abgemeldet.');
    navigate('/login', { replace: true });
  }

  return (
    <div
      className="app-shell min-h-screen bg-paper"
      data-sidebar-collapsed={collapsed ? 'true' : 'false'}
    >
      <a className="skip-link" href="#main-content" onClick={skipToContent}>
        Zum Inhalt springen
      </a>
      <aside className="app-sidebar sticky top-0 h-dvh flex-col overflow-hidden border-r border-line bg-card">
        <Brand collapsed={collapsed} onToggle={toggleCollapsed} />
        <SideNav
          collapsed={collapsed}
          adminOpen={adminOpen || collapsed}
          showAdmin
          adminOnly={isAdmin}
          openTasks={openTasks}
          onToggleAdmin={toggleAdmin}
        />
        <Account
          collapsed={collapsed}
          userName={user?.displayName ?? ''}
          role={roleLabel(user?.role ?? '')}
          onLogout={onLogout}
          onProfile={() => navigate('/profil')}
        />
      </aside>
      <div className="flex min-h-screen min-w-0 flex-col">
        <header className="app-topbar items-center border-b border-line bg-card">
          <button
            ref={menuButton}
            type="button"
            className="icon-button"
            aria-label="Menü öffnen"
            onClick={() => {
              menuNavigated.current = false;
              setMenuOpen(true);
            }}
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <BrandMark small />
        </header>
        {debugOn ? (
          <p className="banner debug">
            Versand-Debugmodus ist aktiv. Mails und neue Rechnungen werden abgefangen.
          </p>
        ) : null}
        <main id="main-content" tabIndex={-1} className="app-main min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
      <Dialog open={menuOpen} onOpenChange={setMenuOpen}>
        <DialogContent
          onCloseAutoFocus={onMenuClosed}
          className="app-drawer left-0 top-0 flex h-full max-h-none w-72 max-w-[90vw] translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none p-0"
        >
          <DialogTitle className="sr-only">Navigation</DialogTitle>
          <DialogDescription className="sr-only">Seiten der Anwendung</DialogDescription>
          <div className="brand-head is-menu">
            <BrandMark menu />
          </div>
          <SideNav
            id="admin-nav-menu"
            collapsed={false}
            adminOpen={adminOpen}
            showAdmin
            adminOnly={isAdmin}
            openTasks={openTasks}
            onToggleAdmin={toggleAdmin}
            onNavigate={leaveMenu}
          />
          <div className="drawer-account">
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                leaveMenu();
                navigate('/profil');
              }}
            >
              Profil
            </Button>
            <Button variant="secondary" className="w-full" onClick={onLogout}>
              <LogOut className="size-4" />
              Abmelden
            </Button>
            <AppVersion />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Brand({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  return (
    <div className="brand-head">
      {collapsed ? (
        <div className="flex flex-col items-center gap-2">
          <BrandMark small />
          <button
            type="button"
            className="icon-button"
            aria-pressed={collapsed}
            aria-label="Sidebar ausklappen"
            onClick={onToggle}
          >
            <PanelLeftOpen className="size-4" aria-hidden />
          </button>
        </div>
      ) : (
        <>
          <BrandMark />
          <button
            type="button"
            className="icon-button brand-toggle"
            aria-pressed={collapsed}
            aria-label="Sidebar einklappen"
            onClick={onToggle}
          >
            <PanelLeftClose className="size-4" aria-hidden />
          </button>
        </>
      )}
    </div>
  );
}

function BrandMark({ small = false, menu = false }: { small?: boolean; menu?: boolean }) {
  const branding = useBranding();
  const src = logoSrc(branding);
  const frameClass = small
    ? 'brand-logo-frame is-small'
    : menu
      ? 'brand-logo-frame is-menu'
      : 'brand-logo-frame is-sidebar';
  return (
    <div className={small ? 'flex min-w-0 items-center gap-2' : 'brand-mark'}>
      {src ? (
        <span className={frameClass}>
          <img className="brand-logo" src={src} alt="" />
        </span>
      ) : small ? null : (
        <p className="text-sm font-semibold uppercase tracking-[0.08em] text-accent-text">Praxis</p>
      )}
      {small && src ? null : (
        <p className={small ? 'truncate font-semibold' : 'brand-title'}>{branding.appTitle}</p>
      )}
    </div>
  );
}

function SideNav({
  id = 'admin-nav',
  collapsed,
  adminOpen,
  showAdmin,
  adminOnly,
  openTasks,
  onToggleAdmin,
  onNavigate,
}: {
  id?: string;
  collapsed: boolean;
  adminOpen: boolean;
  showAdmin: boolean;
  adminOnly: boolean;
  openTasks: number;
  onToggleAdmin: () => void;
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  const adminHere = isAdminPath(pathname);
  const nav = useRef<HTMLElement>(null);
  const { logoPresent } = useBranding();

  useEffect(() => {
    nav.current?.querySelector('a[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname, adminOpen, collapsed, logoPresent]);

  const groups = adminOnly
    ? adminGroups
    : [{ label: 'Fachliche Vorlagen und Einstellungen', links: [privacyLink] }];
  return (
    <nav
      ref={nav}
      className="side-nav flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
      aria-label="Hauptnavigation"
    >
      {links.map((link) => (
        <NavItem
          key={link.to}
          link={link}
          collapsed={collapsed}
          count={link.to === TASKS_PATH ? openTasks : 0}
          onNavigate={onNavigate}
        />
      ))}
      {showAdmin ? (
        <>
          <button
            type="button"
            className={`mt-3 flex w-full cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold uppercase tracking-[0.08em] hover:bg-paper ${
              adminHere ? 'text-accent-text' : 'text-muted'
            }`}
            aria-expanded={adminOpen}
            aria-controls={id}
            aria-label="Administration"
            onClick={onToggleAdmin}
          >
            <ChevronRight
              aria-hidden
              className={`size-3.5 shrink-0 transition-transform ${adminOpen ? 'rotate-90' : ''}`}
            />
            {collapsed ? null : 'Administration'}
          </button>
          <div id={id} className={adminOpen ? 'flex flex-col gap-1' : 'hidden'}>
            {groups.map((group) => (
              <div key={group.label} className="flex flex-col gap-1">
                {collapsed || !adminOnly ? null : <p className="side-nav-group">{group.label}</p>}
                {group.links.map((link) => (
                  <NavItem
                    key={link.to}
                    link={link}
                    collapsed={collapsed}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            ))}
          </div>
        </>
      ) : null}
    </nav>
  );
}

function NavItem({
  link,
  collapsed,
  count = 0,
  onNavigate,
}: {
  link: { to: string; label: string; icon: typeof LayoutDashboard };
  collapsed: boolean;
  count?: number;
  onNavigate?: () => void;
}) {
  const Icon = link.icon;
  const label = count > 0 ? tasksLabel(count) : link.label;
  return (
    <NavLink
      to={link.to}
      end={link.to === '/'}
      title={label}
      aria-label={label}
      onClick={onNavigate}
      className={({ isActive }) =>
        `relative flex items-center gap-2 rounded-md py-2 text-sm font-semibold ${
          collapsed ? 'justify-center' : ''
        } ${isActive ? 'bg-paper text-accent-text' : 'text-text hover:bg-paper'}`
      }
    >
      <Icon className="size-4 shrink-0" />
      {collapsed ? null : link.label}
      {count > 0 ? (
        <span className={collapsed ? 'nav-badge is-collapsed' : 'nav-badge'} aria-hidden>
          {badgeText(count)}
        </span>
      ) : null}
    </NavLink>
  );
}

function Account({
  collapsed,
  userName,
  role,
  onLogout,
  onProfile,
}: {
  collapsed: boolean;
  userName: string;
  role: string;
  onLogout: () => void;
  onProfile: () => void;
}) {
  if (collapsed) {
    return (
      <div className="mt-auto border-t border-line px-2 py-3">
        <Button variant="secondary" className="w-full px-0" aria-label="Profil" onClick={onProfile}>
          <UserRound className="size-4" />
        </Button>
        <Button
          variant="secondary"
          className="mt-2 w-full px-0"
          aria-label="Abmelden"
          onClick={onLogout}
        >
          <LogOut className="size-4" />
        </Button>
        <AppVersion />
      </div>
    );
  }
  return (
    <div className="side-account mt-auto border-t border-line">
      <p className="truncate text-sm">
        <span className="font-semibold">{userName}</span>
        <span className="text-xs text-muted"> · {role}</span>
      </p>
      <div className="mt-2 flex gap-2">
        <Button variant="secondary" className="flex-auto px-2 py-1.5" onClick={onProfile}>
          Profil
        </Button>
        <Button variant="secondary" className="flex-auto px-2 py-1.5" onClick={onLogout}>
          <LogOut className="size-4" />
          Abmelden
        </Button>
      </div>
      <AppVersion />
    </div>
  );
}

function AppVersion() {
  return <p className="app-version">Version {APP_VERSION}</p>;
}
