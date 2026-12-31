import {
  buildCsvExport,
  exportHabitations,
  exportWorks,
  habitationCsvFields,
  workCsvFields,
} from "../services/atlasService.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const exportWorksCsv = asyncHandler(async (request, response) => {
  const rows = await exportWorks(request.validated.query, request.scopeUser);
  const csv = await buildCsvExport(rows, workCsvFields());
  response.type("text/csv; charset=utf-8");
  response.attachment("works.csv");
  return response.send(csv);
});

export const exportHabitationsCsv = asyncHandler(async (request, response) => {
  const rows = await exportHabitations(request.validated.query, request.scopeUser);
  const csv = await buildCsvExport(rows, habitationCsvFields());
  response.type("text/csv; charset=utf-8");
  response.attachment("habitations.csv");
  return response.send(csv);
});
