import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson, apiRequest, apiUrl, downloadCsv } from './client';

const useGet = (path, params) => useQuery({
  queryKey: [path, params],
  queryFn: () => apiRequest(apiUrl(path, params))
});

export const useMe = () => useGet('/api/v1/auth/me');
export const useLookups = () => useGet('/api/v1/lookups');
export const useSummary = (params) => useGet('/api/v1/summary', params);
export const useDashboardQueues = () => useGet('/api/v1/dashboard/queues');
export const useFieldAssignments = () => useGet('/api/v1/field/assignments');
export const useReports = (params) => useGet('/api/v1/reports', params);
export const useNotifications = () => useGet('/api/v1/notifications');
export const useUsers = (params) => useGet('/api/v1/users', params);
export const useHealth = () => useGet('/api/v1/health');
export const useWorks = (params) => useGet('/api/v1/works', params);
export const useHabitations = (params) => useGet('/api/v1/habitations', params);
export const useMapFeatures = (params) => useGet('/api/v1/map/features', params);
export const useAssignments = (params = {}) => useGet('/api/v1/assignments', params);
export const useViewpoints = (appId) => useQuery({
  queryKey: ['viewpoints', appId],
  enabled: Boolean(appId),
  queryFn: () => apiRequest(`/api/v1/works/${encodeURIComponent(appId)}/viewpoints`)
});
export const useSearch = (q) => useQuery({
  queryKey: ['search', q],
  enabled: Boolean(q),
  queryFn: () => apiRequest(apiUrl('/api/v1/search', { q }))
});
export const useHabitationProposals = (status) => useGet('/api/v1/habitation-proposals', status ? { status } : {});
export const useWork = (appId) => useQuery({
  queryKey: ['work', appId],
  enabled: Boolean(appId),
  queryFn: () => apiRequest(`/api/v1/works/${encodeURIComponent(appId)}`)
});
export const useHabitation = (appId) => useQuery({
  queryKey: ['habitation', appId],
  enabled: Boolean(appId),
  queryFn: () => apiRequest(`/api/v1/habitations/${encodeURIComponent(appId)}`)
});
export const useReport = (id) => useQuery({
  queryKey: ['report', id],
  enabled: Boolean(id),
  queryFn: () => apiRequest(`/api/v1/reports/${encodeURIComponent(id)}`)
});
export const usePhotoUrl = (id) => useQuery({
  queryKey: ['photo-url', id],
  enabled: Boolean(id),
  queryFn: () => apiRequest(`/api/v1/photos/${encodeURIComponent(id)}/url`)
});
export const usePhotoAi = (id) => useQuery({
  queryKey: ['photo-ai', id],
  enabled: Boolean(id),
  queryFn: () => apiRequest(`/api/v1/photos/${encodeURIComponent(id)}/ai`)
});
export const useAiUsage = () => useGet('/api/v1/admin/ai-usage');
export const usePriorityHabitations = (mandal) => useQuery({
  queryKey: ['priority-habitations', mandal],
  enabled: Boolean(mandal),
  queryFn: () => apiRequest(apiUrl('/api/v1/priority/habitations', { mandal }))
});
export const useEscalations = () => useGet('/api/v1/escalations');
export const usePhotoCoverage = (appId) => useQuery({
  queryKey: ['photo-coverage', appId],
  enabled: Boolean(appId),
  queryFn: () => apiRequest(`/api/v1/works/${encodeURIComponent(appId)}/photo-coverage`)
});
export const useAdminImports = () => useGet('/api/v1/admin/imports');
export const useReconciliation = () => useGet('/api/v1/admin/reconciliation');
export const useDataQuality = (params = {}) => useGet('/api/v1/data-quality', params);
export const useCorrections = (params = {}) => useGet('/api/v1/corrections', params);
export const useAuditLog = (params = {}) => useGet('/api/v1/audit-log', params);
export const useBackups = () => useGet('/api/v1/admin/backups');
export const useWorkHistory = (appId) => useQuery({
  queryKey: ['work-history', appId],
  enabled: Boolean(appId),
  queryFn: () => apiRequest(`/api/v1/works/${encodeURIComponent(appId)}/history`)
});
export const useContractors = (q) => useGet('/api/v1/contractors', q ? { q } : {});
export const useActions = (params = {}) => useGet('/api/v1/actions', params);
export const useDamageRecords = (params = {}) => useGet('/api/v1/damage-records', params);

function useWorkMutation(appId, path, method = 'POST') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body) => apiJson(`/api/v1/works/${encodeURIComponent(appId)}${path}`, { method, body }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['work', appId] });
      queryClient.invalidateQueries({ queryKey: ['work-history', appId] });
    }
  });
}

export function useUpdateWork(appId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ fieldChanges, reason }) => apiJson(`/api/v1/works/${encodeURIComponent(appId)}`, {
      method: 'PATCH',
      body: { ...fieldChanges, reason }
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['work', appId] })
  });
}

export const useSetSanction = (appId) => useWorkMutation(appId, '/sanction', 'PUT');
export const useSetAgreement = (appId) => useWorkMutation(appId, '/agreement');
export const useAddOfficer = (appId) => useWorkMutation(appId, '/officers');
export const useAddExtension = (appId) => useWorkMutation(appId, '/extensions');
export const useAddBill = (appId) => useWorkMutation(appId, '/bills');
export const useAddClaim = (appId) => useWorkMutation(appId, '/claims');
export const useAddAction = (appId) => useWorkMutation(appId, '/actions');

export function useAddPayment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ billId, values }) => apiJson(`/api/v1/bills/${encodeURIComponent(billId)}/payments`, { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['work'] })
  });
}

export function useUpdateBill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ billId, values }) => apiJson(`/api/v1/bills/${encodeURIComponent(billId)}`, { method: 'PATCH', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['work'] })
  });
}

export function useCreateContractor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values) => apiJson('/api/v1/contractors', { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/contractors'] })
  });
}

export function useUpdateContractor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }) => apiJson(`/api/v1/contractors/${encodeURIComponent(id)}`, { method: 'PATCH', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/contractors'] })
  });
}

export function useUploadHandover(appId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ date, takenOverBy, document }) => {
      const form = new FormData();
      form.append('date', date);
      form.append('takenOverBy', takenOverBy);
      form.append('document', document);
      return apiRequest(`/api/v1/works/${encodeURIComponent(appId)}/handover`, { method: 'POST', body: form });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['work', appId] })
  });
}

export function useCloseAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, note, proof }) => {
      const form = new FormData();
      form.append('note', note);
      form.append('proof', proof);
      return apiRequest(`/api/v1/actions/${encodeURIComponent(id)}/close`, { method: 'POST', body: form });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/actions'] })
  });
}

export function useDocumentUrl(id) {
  return useQuery({
    queryKey: ['document-url', id],
    enabled: Boolean(id),
    queryFn: () => apiRequest(`/api/v1/documents/${encodeURIComponent(id)}/url`)
  });
}

export const useCreateDamage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values) => apiJson('/api/v1/damage-records', { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/damage-records'] })
  });
};
export const useUpdateDamage = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }) => apiJson(`/api/v1/damage-records/${encodeURIComponent(id)}`, { method: 'PATCH', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/damage-records'] })
  });
};
export const useVerifyDamageRepair = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }) => apiJson(`/api/v1/damage-records/${encodeURIComponent(id)}/verify-repair`, { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/damage-records'] })
  });
};

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (credentials) => apiJson('/api/v1/auth/login', { method: 'POST', body: credentials }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/auth/me'] })
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson('/api/v1/auth/logout', { method: 'POST', body: {} }),
    onSuccess: () => queryClient.clear()
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: ({ currentPassword, newPassword }) => apiJson('/api/v1/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword }
    })
  });
}

export function useCreateAssignment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values) => apiJson('/api/v1/assignments', { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/assignments'] })
  });
}

export function useEndAssignment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, to }) => apiJson(`/api/v1/assignments/${encodeURIComponent(id)}`, { method: 'PATCH', body: { to } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/assignments'] })
  });
}

export function useCreateViewpoint(appId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values) => apiJson(`/api/v1/works/${encodeURIComponent(appId)}/viewpoints`, { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['viewpoints', appId] })
  });
}

export function useFieldReportStatus(clientReportIds) {
  return useQuery({
    queryKey: ['field-report-status', clientReportIds],
    enabled: Boolean(clientReportIds?.length),
    queryFn: () => apiRequest(apiUrl('/api/v1/field/reports/status', { clientReportIds: clientReportIds.join(',') }))
  });
}

export function useUpdateHabitation(appId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values) => apiJson(`/api/v1/habitations/${encodeURIComponent(appId)}`, {
      method: 'PATCH',
      body: values
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['habitation', appId] })
  });
}

export function useCreateHabitationProposal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values) => apiJson('/api/v1/habitation-proposals', { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/habitation-proposals'] })
  });
}

export function useDecideHabitationProposal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, approve, reason }) => apiJson(`/api/v1/habitation-proposals/${encodeURIComponent(id)}/decision`, {
      method: 'POST',
      body: { approve, reason }
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/habitation-proposals'] })
  });
}

export function useReviewReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, reason, deadline }) => apiJson(`/api/v1/reports/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: { decision, reason, deadline }
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/reports'] })
  });
}

export function useRetryAi() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => apiJson(`/api/v1/photos/${encodeURIComponent(id)}/ai-retry`, { method: 'POST', body: {} }),
    onSuccess: (_, id) => queryClient.invalidateQueries({ queryKey: ['photo-ai', id] })
  });
}

export function useStartImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values) => apiJson('/api/v1/admin/imports', { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/admin/imports'] })
  });
}

export function useResolveDataQuality() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }) => apiJson(`/api/v1/data-quality/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: values }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/data-quality'] })
  });
}

export function useStartBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson('/api/v1/admin/backups', { method: 'POST', body: {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/admin/backups'] })
  });
}

export function usePriorityWeights() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (weights) => apiJson('/api/v1/priority/weights', { method: 'PUT', body: weights }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['priority-habitations'] })
  });
}

export function useVoiceTranscription() {
  return useMutation({
    mutationFn: ({ audio, lang = 'te' }) => {
      const form = new FormData();
      form.append('audio', audio);
      form.append('lang', lang);
      return apiRequest('/api/v1/voice/transcribe', { method: 'POST', body: form });
    }
  });
}

export function useAssistantQuery() {
  return useMutation({
    mutationFn: (question) => apiJson('/api/v1/assistant/query', { method: 'POST', body: { question } })
  });
}

export async function downloadMandalPdf(mandal) {
  const response = await apiRequest(`/api/v1/reports/mandal/${encodeURIComponent(mandal)}.pdf`);
  const blob = await response.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${mandal}-report.pdf`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id) => apiJson(`/api/v1/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', body: {} }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/notifications'] })
  });
}

export function useQueueRecords(key, params = {}) {
  return useQuery({
    queryKey: ['queue', key, params],
    enabled: Boolean(key),
    queryFn: () => apiRequest(apiUrl(`/api/v1/dashboard/queues/${encodeURIComponent(key)}`, params))
  });
}

export function useExportQueue(key) {
  return useMutation({
    mutationFn: (params) => downloadCsv(`/api/v1/dashboard/queues/${encodeURIComponent(key)}/export.csv`, params)
  });
}

export function useAiDecision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, agree, note }) => apiJson(`/api/v1/photos/${encodeURIComponent(id)}/ai-decision`, {
      method: 'POST',
      body: { agree, note }
    }),
    onSuccess: (_, variables) => queryClient.invalidateQueries({ queryKey: ['photo-ai', variables.id] })
  });
}

export function useSaveUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, values }) => apiJson(id ? `/api/v1/users/${encodeURIComponent(id)}` : '/api/v1/users', {
      method: id ? 'PATCH' : 'POST',
      body: values
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['/api/v1/users'] })
  });
}

export function useExportWorks() {
  return useMutation({
    mutationFn: (params) => downloadCsv('/api/v1/export/works.csv', params)
  });
}

export function useExportHabitations() {
  return useMutation({
    mutationFn: (params) => downloadCsv('/api/v1/export/habitations.csv', params)
  });
}
