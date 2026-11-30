'use client';

import { Trash2, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { MemberRole } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { ALL_MEMBER_ROLES, canManageMemberRole } from '@/lib/auth/permissions';

export interface SerializedMemberView {
  membershipId: string;
  userId: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: MemberRole;
  isActive: boolean;
  createdAt: string;
}

interface TeamMembersPanelProps {
  establishmentId: string;
  actorRole: MemberRole;
  actorUserId: string;
  initialMembers: SerializedMemberView[];
  teamLabels: Dictionary['workspace']['team'];
  roleLabels: Dictionary['rolesSection']['roleLabels'];
}

export function TeamMembersPanel({
  establishmentId,
  actorRole,
  actorUserId,
  initialMembers,
  teamLabels,
  roleLabels,
}: TeamMembersPanelProps) {
  const [members, setMembers] =
    useState<SerializedMemberView[]>(initialMembers);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<MemberRole>('staff');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const assignableRoles = ALL_MEMBER_ROLES.filter((candidate) =>
    canManageMemberRole(actorRole, candidate)
  );
  const canAddMembers = assignableRoles.length > 0;

  async function handleAddMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/members`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email,
            fullName: fullName.trim().length > 0 ? fullName : undefined,
            phone: phone.trim().length > 0 ? phone : undefined,
            password: password.length > 0 ? password : undefined,
            role,
          }),
        }
      );

      const data = (await response.json()) as {
        member?: SerializedMemberView;
        error?: { message?: string };
      };

      if (!response.ok || !data.member) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? teamLabels.genericError,
        });
        return;
      }

      setMembers((prev) => [...prev, data.member!]);
      setEmail('');
      setFullName('');
      setPhone('');
      setPassword('');
      setFeedback({ kind: 'success', text: teamLabels.memberAddedSuccess });
    } catch {
      setFeedback({ kind: 'error', text: teamLabels.genericError });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateMember(
    membershipId: string,
    patch: { role?: MemberRole; isActive?: boolean }
  ) {
    setFeedback(null);
    setBusyId(membershipId);

    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/members/${membershipId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }
      );

      const data = (await response.json()) as {
        member?: SerializedMemberView;
        error?: { message?: string };
      };

      if (!response.ok || !data.member) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? teamLabels.genericError,
        });
        return;
      }

      setMembers((prev) =>
        prev.map((m) => (m.membershipId === membershipId ? data.member! : m))
      );
      setFeedback({ kind: 'success', text: teamLabels.memberUpdatedSuccess });
    } catch {
      setFeedback({ kind: 'error', text: teamLabels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveMember(membershipId: string) {
    setFeedback(null);
    setBusyId(membershipId);

    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/members/${membershipId}`,
        { method: 'DELETE' }
      );

      const data = (await response.json()) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? teamLabels.genericError,
        });
        return;
      }

      setMembers((prev) => prev.filter((m) => m.membershipId !== membershipId));
      setFeedback({ kind: 'success', text: teamLabels.memberRemovedSuccess });
    } catch {
      setFeedback({ kind: 'error', text: teamLabels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-[#14181f]">
          {teamLabels.title}
        </h2>
        <p className="mt-1 text-sm text-[#5a6270]">{teamLabels.subtitle}</p>
      </div>

      {feedback ? (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-[#e6f4ef] text-[#176b54]'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Liste des membres */}
      <div className="mt-6 space-y-3">
        {members.length === 0 ? (
          <p className="text-sm text-[#5a6270]">{teamLabels.emptyList}</p>
        ) : (
          members.map((member) => {
            const canManageTarget =
              canAddMembers &&
              canManageMemberRole(actorRole, member.role) &&
              member.userId !== actorUserId;
            const isBusy = busyId === member.membershipId;

            return (
              <div
                key={member.membershipId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2]/50 px-4 py-3.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#14181f]">
                      {member.fullName}
                    </p>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        member.isActive
                          ? 'bg-[#e6f4ef] text-[#176b54]'
                          : 'bg-neutral-200 text-neutral-600'
                      }`}
                    >
                      {member.isActive
                        ? teamLabels.statusActive
                        : teamLabels.statusInactive}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#5a6270]">
                    {member.email}
                    {member.phone ? ` · ${member.phone}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canManageTarget ? (
                    <>
                      <select
                        aria-label={teamLabels.roleLabel}
                        disabled={isBusy}
                        value={member.role}
                        onChange={(e) =>
                          handleUpdateMember(member.membershipId, {
                            role: e.target.value as MemberRole,
                          })
                        }
                        className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14181f] outline-none focus:border-[#b88a44]"
                      >
                        {assignableRoles.map((r) => (
                          <option key={r} value={r}>
                            {roleLabels[r]}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleUpdateMember(member.membershipId, {
                            isActive: !member.isActive,
                          })
                        }
                        className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#14181f] transition hover:bg-[#faf7f2] disabled:opacity-60"
                      >
                        {member.isActive
                          ? teamLabels.deactivateAction
                          : teamLabels.activateAction}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={teamLabels.removeAction}
                        onClick={() => handleRemoveMember(member.membershipId)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {teamLabels.removeAction}
                      </button>
                    </>
                  ) : (
                    <span className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#5a6270]">
                      {roleLabels[member.role]}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Formulaire d'ajout de membre */}
      {canAddMembers ? (
        <form
          onSubmit={handleAddMember}
          className="mt-8 space-y-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2]/60 p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#14181f]">
            <UserPlus className="h-4 w-4 text-[#b88a44]" />
            <h3>{teamLabels.addTitle}</h3>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <label
                htmlFor="member-email"
                className="block text-xs font-medium text-[#14181f]"
              >
                {teamLabels.emailLabel}
              </label>
              <input
                id="member-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={teamLabels.emailPlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="member-fullname"
                className="block text-xs font-medium text-[#14181f]"
              >
                {teamLabels.fullNameLabel}
              </label>
              <input
                id="member-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={teamLabels.fullNamePlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="member-role"
                className="block text-xs font-medium text-[#14181f]"
              >
                {teamLabels.roleLabel}
              </label>
              <select
                id="member-role"
                value={role}
                onChange={(e) => setRole(e.target.value as MemberRole)}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {roleLabels[r]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="member-phone"
                className="block text-xs font-medium text-[#14181f]"
              >
                {teamLabels.phoneLabel}
              </label>
              <input
                id="member-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={teamLabels.phonePlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="member-password"
                className="block text-xs font-medium text-[#14181f]"
              >
                {teamLabels.passwordLabel}
              </label>
              <input
                id="member-password"
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={teamLabels.passwordPlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-60"
          >
            {submitting ? teamLabels.addingButton : teamLabels.addButton}
          </button>
        </form>
      ) : null}
    </section>
  );
}

