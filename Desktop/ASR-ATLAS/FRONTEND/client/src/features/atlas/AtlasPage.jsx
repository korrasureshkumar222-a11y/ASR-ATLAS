import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  useExportHabitations,
  useExportWorks,
  useHabitations,
  useLookups,
  useMapFeatures,
  useSearch,
  useSummary,
  useWorks
} from '../../api/hooks';
import { EmptyState, ErrorState, LoadingState } from '../../components/StateView';
import PageHeader from '../../components/PageHeader';

const filterKeys = ['mandal', 'gp', 'department', 'assetType', 'workType', 'grant', 'year', 'contractorId', 'officerId', 'status', 'access', 'q'];

export default function AtlasPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchText, setSearchText] = useState(searchParams.get('q') || '');
  const [bbox, setBbox] = useState('');
  const [terrain, setTerrain] = useState(false);
  const mapContainer = useRef(null);
  const map = useRef(null);
  const mapReady = useRef(false);
  const params = useMemo(
    () => Object.fromEntries(filterKeys.map((key) => [key, searchParams.get(key)])),
    [searchParams]
  );
  const lookups = useLookups();
  const works = useWorks({ ...params, page: 1, limit: 50 });
  const habitations = useHabitations({ mandal: params.mandal, gp: params.gp, access: params.access, q: params.q, page: 1, limit: 50 });
  const features = useMapFeatures({ ...params, bbox: bbox || undefined, layers: 'habitations,roads,structures' });
  const summary = useSummary(params);
  const search = useSearch(params.q);
  const exportWorks = useExportWorks();
  const exportHabitations = useExportHabitations();

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setSearchParams((current) => {
        if (searchText) current.set('q', searchText);
        else current.delete('q');
        return current;
      });
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [searchText, setSearchParams]);

  useEffect(() => {
    if (!mapContainer.current || map.current) return undefined;
    const mapInstance = new maplibregl.Map({
      container: mapContainer.current,
      style: import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty'
    });
    map.current = mapInstance;
    mapInstance.addControl(new maplibregl.NavigationControl(), 'top-right');
    mapInstance.addControl(new maplibregl.AttributionControl({ compact: false }));
    const updateBounds = () => {
      const bounds = mapInstance.getBounds();
      setBbox([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].join(','));
    };
    mapInstance.on('load', () => {
      mapReady.current = true;
      updateBounds();
    });
    mapInstance.on('moveend', updateBounds);
    return () => {
      mapReady.current = false;
      mapInstance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const mapInstance = map.current;
    const terrainUrl = import.meta.env.VITE_TERRAIN_SOURCE_URL;
    if (!mapReady.current || !mapInstance || !terrainUrl) return;
    if (terrain) {
      if (!mapInstance.getSource('terrain-dem')) mapInstance.addSource('terrain-dem', { type: 'raster-dem', tiles: [terrainUrl], tileSize: 256 });
      mapInstance.setTerrain({ source: 'terrain-dem', exaggeration: 1.2 });
    } else {
      mapInstance.setTerrain(null);
    }
  }, [terrain]);

  useEffect(() => {
    const mapInstance = map.current;
    if (!mapReady.current || !mapInstance || !features.data?.data) return;
    const data = features.data.data;
    const source = mapInstance.getSource('atlas');
    if (source) source.setData(data);
    else {
      mapInstance.addSource('atlas', {
        type: 'geojson',
        data,
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50
      });
      mapInstance.addLayer({
        id: 'atlas-clusters',
        type: 'circle',
        source: 'atlas',
        filter: ['has', 'point_count'],
        paint: { 'circle-color': '#173f35', 'circle-radius': ['step', ['get', 'point_count'], 18, 20, 24, 50, 30] }
      });
      mapInstance.addLayer({
        id: 'atlas-cluster-count',
        type: 'symbol',
        source: 'atlas',
        filter: ['has', 'point_count'],
        layout: { 'text-field': '{point_count_abbreviated}', 'text-size': 12 }
      });
      mapInstance.addLayer({
        id: 'atlas-points',
        type: 'circle',
        source: 'atlas',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-radius': 6,
          'circle-color': [
            'case',
            ['==', ['get', 'status'], 'IN_PROGRESS'], '#1d74b6',
            ['==', ['get', 'status'], 'HALTED'], '#c94a47',
            ['==', ['get', 'status'], 'NOT_GROUNDED'], '#4b5150',
            ['==', ['get', 'access'], 'suspected_unconnected'], '#d49a45',
            ['==', ['get', 'access'], 'confirmed_unconnected'], '#d49a45',
            ['==', ['get', 'assetType'], 'road'], '#c59a62',
            '#173f35'
          ],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1
        }
      });
      mapInstance.addLayer({
        id: 'atlas-lines',
        type: 'line',
        source: 'atlas',
        filter: ['==', '$type', 'LineString'],
        paint: { 'line-color': '#c59a62', 'line-width': 3 }
      });
      mapInstance.on('click', 'atlas-clusters', (event) => {
        const featuresAtPoint = mapInstance.queryRenderedFeatures(event.point, { layers: ['atlas-clusters'] });
        const clusterId = featuresAtPoint[0]?.properties?.cluster_id;
        if (clusterId !== undefined) mapInstance.getSource('atlas').getClusterExpansionZoom(clusterId, () => {});
      });
    }
  }, [features.data]);

  function updateFilter(key, value) {
    setSearchParams((current) => {
      if (value) current.set(key, value);
      else current.delete(key);
      return current;
    });
  }

  const lookupData = lookups.data?.data || {};
  const filterOptions = [
    ['mandal', 'Mandal', lookupData.mandals],
    ['gp', 'Gram Panchayat', lookupData.gps],
    ['department', 'Department', lookupData.departments],
    ['assetType', 'Asset type', ['road', 'structure']],
    ['workType', 'Work type', lookupData.workTypes],
    ['grant', 'Grant', lookupData.grants],
    ['year', 'Year', lookupData.years],
    ['contractorId', 'Contractor', lookupData.contractors],
    ['officerId', 'Officer', lookupData.officers],
    ['status', 'Status', lookupData.workStatuses || ['IN_PROGRESS', 'HALTED', 'NOT_GROUNDED', 'COMPLETED_HANDOVER_PENDING', 'HANDED_OVER']],
    ['access', 'Village access', ['connected', 'suspected_unconnected', 'confirmed_unconnected', 'unknown']]
  ];

  return (
    <>
      <PageHeader title="Interactive atlas" subtitle="Map, list, count and export use the same URL filters" actions={
        <div className="button-row">
          <button className="button secondary" disabled={exportWorks.isPending} onClick={() => exportWorks.mutate(params)}>Export works</button>
          <button className="button secondary" disabled={exportHabitations.isPending} onClick={() => exportHabitations.mutate({ mandal: params.mandal, gp: params.gp, access: params.access, q: params.q })}>Export villages</button>
        </div>
      } />
      <section className="filter-panel">
        {import.meta.env.VITE_TERRAIN_SOURCE_URL && <button type="button" className="button secondary" onClick={() => setTerrain((current) => !current)}>{terrain ? 'Disable 3D terrain' : 'Enable 3D terrain'}</button>}
        <label>Village or work search
          <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search..." />
        </label>
        {filterOptions.map(([key, label, values]) => (
          <label key={key}>{label}
            <select value={params[key] || ''} onChange={(event) => updateFilter(key, event.target.value)}>
              <option value="">All</option>
              {(values || []).map((value) => <option key={typeof value === 'object' ? value.id : value} value={typeof value === 'object' ? value.id : value}>{typeof value === 'object' ? value.name : value}</option>)}
            </select>
          </label>
        ))}
      </section>
      {search.isError && <ErrorState error={search.error} retry={search.refetch} />}
      {search.data?.data && (search.data.data.habitations?.length > 0 || search.data.data.works?.length > 0) && (
        <section className="search-results">
          {search.data.data.habitations?.map((item) => <Link key={item.appId} to={`/villages/${encodeURIComponent(item.appId)}`}>{item.name || 'Not recorded'}</Link>)}
          {search.data.data.works?.map((item) => <Link key={item.appId} to={`/works/${encodeURIComponent(item.appId)}`}>{item.name || 'Not recorded'}</Link>)}
        </section>
      )}
      <div className="atlas-layout">
        <div className="map-wrap">
          <div ref={mapContainer} className="map-panel" aria-label="ASR Atlas map" />
          <div className="map-legend">
            <span><i style={{ background: '#1d74b6' }} />In progress</span>
            <span><i style={{ background: '#c94a47' }} />Halted</span>
            <span><i style={{ background: '#4b5150' }} />Not grounded</span>
            <span><i style={{ background: '#c59a62' }} />Road</span>
            <span><i style={{ background: '#d49a45' }} />Unconnected village</span>
          </div>
        </div>
        <div className="atlas-list">
          <div className="summary-strip">
            <span>Matched records: <strong>{summary.data?.data?.total ?? 'Not recorded'}</strong></span>
            <span>Unmapped: <strong>{summary.data?.data?.unmapped ?? 'Not recorded'}</strong></span>
            <span>Map features: <strong>{features.data?.data?.features?.length ?? 'Not recorded'}</strong></span>
          </div>
          {features.isError && <ErrorState error={features.error} retry={features.refetch} />}
          {works.isPending || habitations.isPending ? <LoadingState /> : null}
          {works.isError && <ErrorState error={works.error} retry={works.refetch} />}
          {habitations.isError && <ErrorState error={habitations.error} retry={habitations.refetch} />}
          {works.data?.data?.length === 0 && habitations.data?.data?.length === 0 && <EmptyState />}
          <div className="record-list">
            {works.data?.data?.map((work) => <Link to={`/works/${encodeURIComponent(work.appId)}`} key={work.appId}><strong>{work.name || 'Not recorded'}</strong><span>{work.mandal || 'Not recorded'} · {work.status || 'Not recorded'}</span></Link>)}
            {habitations.data?.data?.map((habitation) => <Link to={`/villages/${encodeURIComponent(habitation.appId)}`} key={habitation.appId}><strong>{habitation.name || 'Not recorded'}</strong><span>{habitation.mandal || 'Not recorded'} · {habitation.access || 'Not recorded'}</span></Link>)}
          </div>
        </div>
      </div>
    </>
  );
}
