import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError, isTokenError, isUnauthorized } from './api-client';

export function createQueryClient(): QueryClient {
  // Si el enlace deja de servir a mitad del flujo se vuelve a pedir la sesión:
  // ella decide si toca la pantalla 05 (ya reservó) o la E1 (caducado)
  function handleError(error: Error) {
    if (isTokenError(error)) void queryClient.invalidateQueries({ queryKey: ['session'] });
    // La sesión del panel ha terminado: se vuelve a mostrar el inicio de sesión
    if (isUnauthorized(error)) queryClient.setQueryData(['admin-user'], null);
  }

  const queryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.queryKey[0] !== 'session') handleError(error);
      },
    }),
    mutationCache: new MutationCache({ onError: handleError }),
    defaultOptions: {
      queries: {
        // Los errores 4xx no se reintentan
        retry: (failures, error) => {
          const isClientError =
            error instanceof ApiError && error.status >= 400 && error.status < 500;
          return !isClientError && failures < 2;
        },
      },
    },
  });
  return queryClient;
}
