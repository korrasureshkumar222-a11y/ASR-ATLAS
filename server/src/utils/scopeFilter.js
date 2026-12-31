export function scopeFilter(user, resource = "work") {
  const scopedMandals = user.role === "ENGINEER"
    ? user.assignedMandals ?? []
    : user.mandals ?? [];

  if (resource === "user") {
    return user.role === "ADMIN" ? {} : { _id: user.id ?? user._id };
  }

  if (resource === "mandal") {
    if (user.role === "ADMIN" || user.role === "DISTRICT_OFFICER") {
      return {};
    }
    return { name: { $in: scopedMandals } };
  }

  if (resource === "gramPanchayat") {
    if (user.role === "ADMIN" || user.role === "DISTRICT_OFFICER") {
      return {};
    }
    return { mandal: { $in: scopedMandals } };
  }

  if (user.role === "ADMIN" || user.role === "DISTRICT_OFFICER") {
    return {};
  }

  if (["EE", "DEE", "REVIEWER"].includes(user.role)) {
    const filter = { mandal: { $in: user.mandals ?? [] } };
    if (!["habitation", "gramPanchayat", "mandal", "proposal"].includes(resource)) {
      filter.department = user.department ?? null;
    }
    return filter;
  }

  if (user.role === "ENGINEER") {
    if (resource === "habitation") {
      return { appId: { $in: user.assignedHabitationAppIds ?? [] } };
    }
    if (resource === "proposal") {
      return { mandal: { $in: user.assignedMandals ?? [] } };
    }
    if (resource === "gramPanchayat") {
      return { mandal: { $in: user.assignedMandals ?? [] } };
    }
    if (resource === "mandal") {
      return { name: { $in: user.assignedMandals ?? [] } };
    }
    return { appId: { $in: user.assignedWorkAppIds ?? [] } };
  }

  return { _id: { $in: [] } };
}
