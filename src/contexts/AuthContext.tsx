import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { User, WorkSession } from '../types/auth';

interface ModuleSession {
  employee: User;
  session: WorkSession;
}

interface AuthContextType {
  adminUser: User | null;
  moduleSessions: Record<WorkSession['module'], ModuleSession | null>;
  loginAdmin: (email: string, password: string) => Promise<boolean>;
  loginEmployee: (email: string, password: string, module: WorkSession['module']) => Promise<boolean>;
  logoutAdmin: () => void;
  logoutEmployee: (module: WorkSession['module']) => Promise<void>;
  getModuleSession: (module: WorkSession['module']) => ModuleSession | null;
  refreshModuleSessions: () => Promise<void>;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [moduleSessions, setModuleSessions] = useState<Record<WorkSession['module'], ModuleSession | null>>({
    pos: null,
    inventory_exhibition: null,
    inventory_warehouse: null,
  });

  useEffect(() => {
    const storedAdmin = localStorage.getItem('adminUser');
    const storedModuleSessions = localStorage.getItem('moduleSessions');

    if (storedAdmin) setAdminUser(JSON.parse(storedAdmin));
    if (storedModuleSessions) setModuleSessions(JSON.parse(storedModuleSessions));
  }, []);

  const loginAdmin = async (email: string, password: string): Promise<boolean> => {
    try {
      const { data: user } = await supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .eq('role', 'admin')
        .eq('active', true)
        .maybeSingle();

      if (user && user.pos_password && password === user.pos_password) {
        setAdminUser(user);
        localStorage.setItem('adminUser', JSON.stringify(user));
        return true;
      }
      return false;
    } catch (error) {
      console.error('Error en login admin:', error);
      return false;
    }
  };

  const loginEmployee = async (
    emailOrCedula: string,
    password: string,
    module: WorkSession['module']
  ): Promise<boolean> => {
    try {
      // Buscar por email o cédula
      const { data: users } = await supabase
        .from('users')
        .select('*')
        .eq('active', true)
        .or(`email.eq.${emailOrCedula},cedula.eq.${emailOrCedula}`);

      const user = users && users.length > 0 ? users[0] : null;

      console.log('User found:', user ? 'Yes' : 'No', { emailOrCedula, active: user?.active });
      if (!user) return false;

      const { data: activeSessions } = await supabase
        .from('work_sessions')
        .select('*')
        .eq('user_id', user.id)
        .eq('module', module)
        .is('logout_time', null);

      if (activeSessions && activeSessions.length > 0) {
        alert('Este empleado ya tiene una sesión activa en este módulo. Debe cerrar sesión primero.');
        return false;
      }

      let passwordMatch = false;
      if (module === 'pos' && user.pos_password === password) {
        passwordMatch = true;
      } else if ((module === 'inventory_exhibition' || module === 'inventory_warehouse') && user.inventory_password === password) {
        passwordMatch = true;
      }

      console.log('Login attempt:', { emailOrCedula, module, passwordMatch, hasInventoryPassword: !!user.inventory_password });

      if (passwordMatch) {
        const { data: session } = await supabase
          .from('work_sessions')
          .insert([{ user_id: user.id, module, login_time: new Date().toISOString() }])
          .select()
          .single();

        if (session) {
          const newModuleSessions = {
            ...moduleSessions,
            [module]: { employee: user, session }
          };
          setModuleSessions(newModuleSessions);
          localStorage.setItem('moduleSessions', JSON.stringify(newModuleSessions));
          return true;
        }
      }
      return false;
    } catch (error) {
      console.error('Error en login empleado:', error);
      return false;
    }
  };

  const logoutAdmin = () => {
    setAdminUser(null);
    localStorage.removeItem('adminUser');
  };

  const logoutEmployee = async (module: WorkSession['module']) => {
    const moduleSession = moduleSessions[module];
    if (moduleSession?.session) {
      await supabase
        .from('work_sessions')
        .update({ logout_time: new Date().toISOString() })
        .eq('id', moduleSession.session.id);
    }
    const newModuleSessions = {
      ...moduleSessions,
      [module]: null
    };
    setModuleSessions(newModuleSessions);
    localStorage.setItem('moduleSessions', JSON.stringify(newModuleSessions));
  };

  const getModuleSession = (module: WorkSession['module']) => {
    return moduleSessions[module];
  };

  const refreshModuleSessions = async () => {
    const storedModuleSessions = localStorage.getItem('moduleSessions');
    if (storedModuleSessions) {
      const sessions = JSON.parse(storedModuleSessions);

      // Verificar cada sesión activa en la base de datos
      const modules: WorkSession['module'][] = ['pos', 'inventory_exhibition', 'inventory_warehouse'];
      const updatedSessions: Record<WorkSession['module'], ModuleSession | null> = {
        pos: null,
        inventory_exhibition: null,
        inventory_warehouse: null,
      };

      for (const module of modules) {
        const storedSession = sessions[module];
        if (storedSession?.session?.id) {
          // Verificar si la sesión sigue activa en la base de datos
          const { data: dbSession } = await supabase
            .from('work_sessions')
            .select('*')
            .eq('id', storedSession.session.id)
            .is('logout_time', null)
            .maybeSingle();

          if (dbSession) {
            // Obtener datos actualizados del empleado
            const { data: employee } = await supabase
              .from('users')
              .select('*')
              .eq('id', dbSession.user_id)
              .eq('active', true)
              .maybeSingle();

            if (employee) {
              updatedSessions[module] = {
                employee,
                session: dbSession as WorkSession
              };
            }
          }
        }
      }

      setModuleSessions(updatedSessions);
      localStorage.setItem('moduleSessions', JSON.stringify(updatedSessions));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        adminUser,
        moduleSessions,
        loginAdmin,
        loginEmployee,
        logoutAdmin,
        logoutEmployee,
        getModuleSession,
        refreshModuleSessions,
        isAdmin: !!adminUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  }
  return context;
}
