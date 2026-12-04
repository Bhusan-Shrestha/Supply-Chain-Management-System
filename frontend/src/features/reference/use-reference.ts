import { useQuery } from '@tanstack/react-query';
import { districtListSchema, localLevelListSchema, type Address } from '@scms/schemas';
import { publicApi } from '@/lib/api';

type Province = Address['province'];

/** Districts of one province. Static data, so it is cached for the whole visit. */
export function useDistricts(province: Province | '') {
  return useQuery({
    queryKey: ['reference', 'districts', province],
    queryFn: ({ signal }) =>
      publicApi.get(
        `/reference/districts?province=${encodeURIComponent(province)}`,
        districtListSchema,
        { signal },
      ),
    enabled: province !== '',
    staleTime: Infinity,
  });
}

export function useLocalLevels(districtId: string | undefined) {
  return useQuery({
    queryKey: ['reference', 'local-levels', districtId],
    queryFn: ({ signal }) => {
      const url = districtId
        ? `/reference/local-levels?districtId=${encodeURIComponent(districtId)}`
        : '/reference/local-levels';
      return publicApi.get(url, localLevelListSchema, { signal });
    },
    enabled: districtId !== undefined,
    staleTime: Infinity,
  });
}
