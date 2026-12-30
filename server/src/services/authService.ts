import type { ChangePasswordDTO, CurrentUser, LoginDTO, UpdateProfileDTO } from '@app/shared';
import type { Database, EmployeeRecord } from '../repositories/dataStore';
import { AppError } from '../utils/appError';
import { LoginThrottle } from '../utils/loginThrottle';
import { hashPassword, verifyPassword } from '../utils/password';
import { createSessionToken, hashSessionToken } from '../utils/sessionToken';
import { requireViewer } from './access';
import { recordAudit } from './auditTrail';
import { timestamp, today, type AuthContext, type ServiceContext } from './context';
import { toFullEmployee } from './mappers';

export interface SessionState {
  auth: AuthContext;
  role: EmployeeRecord['role'];
  mustChangePassword: boolean;
}

export class AuthService {
  /** Login limits, both per IP: by what was typed, and by the account it names. */
  private readonly identifierThrottle: LoginThrottle;
  private readonly accountThrottle: LoginThrottle;
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly ctx: ServiceContext) {
    this.identifierThrottle = new LoginThrottle(ctx.now);
    this.accountThrottle = new LoginThrottle(ctx.now);
    this.dummyHash = this.createDummyHash();
  }

  /** The session behind a cookie token, or undefined when it is unknown, expired or disabled. */
  findSession(token: string): SessionState | undefined {
    const db = this.ctx.store.read();
    const tokenHash = hashSessionToken(token);
    const session = db.sessions.find((item) => item.tokenHash === tokenHash);
    if (!session || Date.parse(session.expiresAt) <= this.ctx.now().getTime()) return undefined;
    const employee = db.employees.find((item) => item.id === session.employeeId);
    if (employee?.status !== 'active') return undefined;
    return {
      auth: { employeeId: employee.id, tokenHash },
      role: employee.role,
      mustChangePassword: employee.mustChangePassword,
    };
  }

  async login(
    dto: LoginDTO,
    ip: string,
    previousToken: string | undefined,
  ): Promise<{ token: string; user: CurrentUser }> {
    const keyOf = (value: string): string => `${ip}\n${value}`;
    // Refused before the account is looked up, so an unknown identifier behaves the same.
    this.identifierThrottle.attempt(keyOf(dto.identifier));

    const found = this.ctx.store
      .read()
      .employees.find(
        (item) => item.email === dto.identifier || item.username === dto.identifier,
      );
    const usable = found?.status === 'active' ? found : undefined;
    // A full account limit fails like a wrong password: a 429 would link email and username.
    const account =
      usable && this.accountThrottle.tryAttempt(keyOf(usable.id)) ? usable : undefined;
    // Always run scrypt once, so timing does not show whether the account exists.
    const hash = account ? account.passwordHash : await this.getDummyHash();
    const matches = await verifyPassword(dto.password, hash);
    if (!account || !matches) throw new AppError('INVALID_CREDENTIALS');

    const token = createSessionToken();
    const previousHash = previousToken ? hashSessionToken(previousToken) : undefined;
    const { user, names } = await this.ctx.store.mutate((draft) => {
      // Deactivation or a password reset may have happened while scrypt ran.
      const employee = draft.employees.find((item) => item.id === account.id);
      if (employee?.status !== 'active' || employee.passwordHash !== hash) {
        throw new AppError('INVALID_CREDENTIALS');
      }
      const now = this.ctx.now().getTime();
      draft.sessions = draft.sessions.filter(
        (session) => Date.parse(session.expiresAt) > now && session.tokenHash !== previousHash,
      );
      draft.sessions.push({
        tokenHash: hashSessionToken(token),
        employeeId: employee.id,
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + this.ctx.sessionTtlMs).toISOString(),
      });
      recordAudit(
        draft,
        timestamp(this.ctx),
        employee,
        'auth.login',
        employee.id,
        `${employee.name} signed in`,
      );
      return {
        user: this.toCurrentUser(draft, employee),
        names: [employee.email, employee.username],
      };
    });
    this.accountThrottle.clear(keyOf(account.id));
    names.forEach((name) => this.identifierThrottle.clear(keyOf(name)));
    return { token, user };
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const tokenHash = hashSessionToken(token);
    if (!this.ctx.store.read().sessions.some((item) => item.tokenHash === tokenHash)) return;
    await this.ctx.store.mutate((draft) => {
      draft.sessions = draft.sessions.filter((item) => item.tokenHash !== tokenHash);
    });
  }

  currentUser(auth: AuthContext): CurrentUser {
    const db = this.ctx.store.read();
    return this.toCurrentUser(db, requireViewer(db, auth));
  }

  async changePassword(auth: AuthContext, dto: ChangePasswordDTO): Promise<void> {
    const { passwordChangeThrottle: throttle } = this.ctx;
    throttle.attempt(auth.employeeId);
    const { passwordHash } = requireViewer(this.ctx.store.read(), auth);
    if (!(await verifyPassword(dto.currentPassword, passwordHash))) {
      throw new AppError('INVALID_CURRENT_PASSWORD');
    }
    throttle.clear(auth.employeeId);
    const newHash = await hashPassword(dto.newPassword, this.ctx.scryptCost);

    await this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth);
      if (viewer.passwordHash !== passwordHash) throw new AppError('INVALID_CURRENT_PASSWORD');
      viewer.passwordHash = newHash;
      viewer.mustChangePassword = false;
      viewer.updatedAt = timestamp(this.ctx);
      draft.sessions = draft.sessions.filter(
        (item) => item.employeeId !== viewer.id || item.tokenHash === auth.tokenHash,
      );
      recordAudit(
        draft,
        viewer.updatedAt,
        viewer,
        'auth.password_changed',
        viewer.id,
        `${viewer.name} changed their password`,
      );
    });
  }

  async updateProfile(auth: AuthContext, dto: UpdateProfileDTO): Promise<CurrentUser> {
    const current = requireViewer(this.ctx.store.read(), auth);
    if (current.phone === dto.phone) return this.currentUser(auth);
    return this.ctx.store.mutate((draft) => {
      const viewer = requireViewer(draft, auth);
      viewer.phone = dto.phone;
      viewer.updatedAt = timestamp(this.ctx);
      recordAudit(
        draft,
        viewer.updatedAt,
        viewer,
        'employee.updated',
        viewer.id,
        `Updated ${viewer.name}: phone`,
      );
      return this.toCurrentUser(draft, viewer);
    });
  }

  private toCurrentUser(db: Readonly<Database>, employee: EmployeeRecord): CurrentUser {
    return {
      user: toFullEmployee(db, employee),
      mustChangePassword: employee.mustChangePassword,
      companyTimeZone: this.ctx.companyTimeZone,
      today: today(this.ctx),
    };
  }

  private createDummyHash(): Promise<string> {
    const hash = hashPassword(createSessionToken(), this.ctx.scryptCost);
    // A failure is retried and reported by the next login that needs the hash.
    hash.catch(() => (this.dummyHash = undefined));
    return hash;
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash = this.dummyHash ?? this.createDummyHash();
    return this.dummyHash;
  }
}
