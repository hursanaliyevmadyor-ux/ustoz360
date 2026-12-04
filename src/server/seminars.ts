import { randomUUID } from "node:crypto";
import { ApiError } from "./auth";
import { db } from "./db";

export const endsAt = (s: { startsAt: Date; durationMin: number | null }) =>
  new Date(s.startsAt.getTime() + (s.durationMin ?? 60) * 60_000);

export async function seminarList(userId: string) {
  const rows = await db.seminar.findMany({
    where: { OR: [{active:true},{organizerId:userId}] },
    orderBy: { startsAt: "desc" },
    include: { _count: { select: { registrations: true } }, registrations: { where: { userId } } },
  });
  const now = Date.now();
  return { seminars: rows.map(({ registrations, _count, roomCode: _roomCode, organizerId, ...s }) => {
    const registration = registrations[0];
    const ended = endsAt(s).getTime() <= now;
    return { ...s, link: s.active && !ended && (registration || !s.capacity) ? s.link : null,
      registered: Boolean(registration), seatsTaken: _count.registrations,
      mine: organizerId === userId,
      certificateId: registration?.certificateId ?? null, ended,
      recordingUrl: ended ? s.recordingUrl : null, presentationUrl: s.presentationUrl };
  }).sort((a,b) => Number(a.ended) - Number(b.ended) || (a.ended ? b.startsAt.getTime() - a.startsAt.getTime() : a.startsAt.getTime() - b.startsAt.getTime())) };
}

export async function registerSeminar(id: string, userId: string, cancel: boolean) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Seminar" WHERE id = ${id} FOR UPDATE`;
    const seminar = await tx.seminar.findUnique({ where: { id } });
    if (!seminar || !seminar.active) throw new ApiError(404, "Seminar topilmadi.");
    if (seminar.startsAt.getTime() <= Date.now()) throw new ApiError(409, "Ro‘yxatdan o‘tish yakunlangan.");
    const where = { seminarId_userId: { seminarId: id, userId } };
    const existing = await tx.seminarRegistration.findUnique({ where });
    if (cancel) {
      if (existing) await tx.seminarRegistration.delete({ where });
      return { registered: false };
    }
    if (!existing) {
      const count = await tx.seminarRegistration.count({ where: { seminarId: id } });
      if (seminar.capacity !== null && count >= seminar.capacity) throw new ApiError(409, "Bo‘sh o‘rin qolmadi.");
      await tx.seminarRegistration.create({ data: { seminarId: id, userId } });
    }
    return { registered: true };
  });
}

export async function seminarParticipants(id: string) {
  const seminar = await db.seminar.findUnique({ where: { id }, select: { id: true, title: true, startsAt: true, durationMin: true } });
  if (!seminar) throw new ApiError(404, "Seminar topilmadi.");
  const rows = await db.seminarRegistration.findMany({ where: { seminarId: id }, include: { user: { select: { name: true } } }, orderBy: { registeredAt: "asc" } });
  return { seminar, ended: endsAt(seminar).getTime() <= Date.now(), participants: rows.map(r => ({ userId: r.userId, name: r.user.name ?? "Foydalanuvchi", attended: Boolean(r.attendedAt), certificateId: r.certificateId })) };
}

export async function confirmAttendance(id: string, userId: string) {
  const seminar = await db.seminar.findUnique({ where: { id } });
  if (!seminar) throw new ApiError(404, "Seminar topilmadi.");
  if (endsAt(seminar).getTime() > Date.now()) throw new ApiError(409, "Seminar hali tugamagan.");
  await db.seminarRegistration.updateMany({
    where: { seminarId: id, userId, attendedAt: null },
    data: { attendedAt: new Date(), certificateId: randomUUID() },
  });
  const row = await db.seminarRegistration.findUnique({ where: { seminarId_userId: { seminarId: id, userId } } });
  if (!row) throw new ApiError(404, "Ishtirokchi topilmadi.");
  return { certificateId: row.certificateId };
}
