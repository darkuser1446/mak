import { NextResponse } from 'next/server';
import { invalidateProfileCache, requireAdmin } from '@/lib/auth';
import { deriveInternalPinPassword } from '@/lib/pin';
import { isValidIndianMobile, isValidPin, normalizePhone, phoneToAuthEmail } from '@/lib/validation';
import { createAdminServiceClient } from '@/lib/supabase/server';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.response;

  const { auth } = gate;
  const { id } = await context.params;
  const adminClient = createAdminServiceClient();

  try {
    const { data: existing } = await adminClient
      .from('profiles')
      .select('*')
      .eq('id', id)
      .eq('role', 'mr')
      .maybeSingle();

    if (!existing) {
      return NextResponse.json({ error: 'MR not found.' }, { status: 404 });
    }

    const body = await request.json();
    const auditEntries: Record<string, unknown>[] = [];
    const updates: Record<string, unknown> = {};

    if (body.name !== undefined) {
      const nextName = String(body.name).trim();
      if (!nextName) {
        return NextResponse.json({ error: 'Name cannot be empty.' }, { status: 400 });
      }
      if (nextName !== existing.name) {
        updates.name = nextName;
        auditEntries.push({
          actor_id: auth.userId,
          actor_name: auth.profile.name,
          actor_role: 'admin',
          entity_type: 'profile',
          entity_id: id,
          action: 'edit_mr',
          field_name: 'name',
          old_value: existing.name,
          new_value: nextName,
        });
      }
    }

    if (body.hq_id !== undefined && body.hq_id !== existing.hq_id) {
      updates.hq_id = body.hq_id;
      auditEntries.push({
        actor_id: auth.userId,
        actor_name: auth.profile.name,
        actor_role: 'admin',
        entity_type: 'profile',
        entity_id: id,
        action: 'edit_mr',
        field_name: 'hq_id',
        old_value: existing.hq_id,
        new_value: body.hq_id,
      });
    }

    if (body.phone !== undefined) {
      const nextPhone = normalizePhone(String(body.phone));
      if (!isValidIndianMobile(nextPhone)) {
        return NextResponse.json({ error: 'Valid 10-digit mobile number is required.' }, { status: 400 });
      }
      if (nextPhone !== existing.phone) {
        const { data: conflict } = await adminClient
          .from('profiles')
          .select('id')
          .eq('phone', nextPhone)
          .neq('id', id)
          .maybeSingle();
        if (conflict) {
          return NextResponse.json({ error: 'Mobile number already used by another user.' }, { status: 409 });
        }
        const nextEmail = phoneToAuthEmail(nextPhone);
        const { error: authPhoneErr } = await adminClient.auth.admin.updateUserById(id, {
          email: nextEmail,
          email_confirm: true,
        });
        if (authPhoneErr) {
          return NextResponse.json({ error: authPhoneErr.message }, { status: 500 });
        }
        updates.phone = nextPhone;
        updates.email = nextEmail;
        auditEntries.push({
          actor_id: auth.userId,
          actor_name: auth.profile.name,
          actor_role: 'admin',
          entity_type: 'profile',
          entity_id: id,
          action: 'edit_mr',
          field_name: 'phone',
          old_value: existing.phone,
          new_value: nextPhone,
        });
      }
    }

    if (body.is_active !== undefined) {
      const nextActive = Boolean(body.is_active);
      if (nextActive !== existing.is_active) {
        updates.is_active = nextActive;
        // Also sign out active sessions if deactivated
        if (!nextActive) {
          await adminClient.auth.admin.signOut(id).catch(() => {});
        }
        auditEntries.push({
          actor_id: auth.userId,
          actor_name: auth.profile.name,
          actor_role: 'admin',
          entity_type: 'profile',
          entity_id: id,
          action: nextActive ? 'reactivate_mr' : 'deactivate_mr',
          field_name: 'is_active',
          old_value: String(existing.is_active),
          new_value: String(nextActive),
        });
      }
    }

    if (body.reset_pin !== undefined && body.reset_pin !== '') {
      const nextPin = String(body.reset_pin).trim();
      if (!isValidPin(nextPin)) {
        return NextResponse.json({ error: 'PIN must be exactly 4 digits.' }, { status: 400 });
      }
      const { error: pinErr } = await adminClient.auth.admin.updateUserById(id, {
        password: deriveInternalPinPassword(nextPin),
      });
      if (pinErr) {
        return NextResponse.json({ error: pinErr.message }, { status: 500 });
      }
      updates.failed_pin_attempts = 0;
      updates.locked_until = null;
      auditEntries.push({
        actor_id: auth.userId,
        actor_name: auth.profile.name,
        actor_role: 'admin',
        entity_type: 'profile',
        entity_id: id,
        action: 'reset_pin',
        field_name: 'pin',
        old_value: '****',
        new_value: 'reset_by_admin',
      });
    }

    if (Object.keys(updates).length > 0) {
      const { error: updateErr } = await adminClient
        .from('profiles')
        .update(updates)
        .eq('id', id);
      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }
    }

    if (auditEntries.length > 0) {
      await adminClient.from('audit_logs').insert(auditEntries);
    }

    invalidateProfileCache(id);

    const { data: updated } = await adminClient
      .from('profiles')
      .select('*, hqs(name)')
      .eq('id', id)
      .single();

    const hqObj = updated?.hqs as unknown as { name: string } | null;
    return NextResponse.json({
      ok: true,
      mr: { ...updated, hq_name: hqObj?.name ?? '' },
    });
  } catch (err) {
    console.error('Update MR error:', err);
    return NextResponse.json({ error: 'Failed to update MR.' }, { status: 500 });
  }
}
