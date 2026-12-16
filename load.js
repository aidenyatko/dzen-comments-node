import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 20 },
    { duration: '1m', target: 50 },
    { duration: '15s', target: 0 },
  ],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<500'] },
};
export default function () {
  const response = http.get(__ENV.BASE + '/comments?page=' + Math.ceil(Math.random() * 10));
  check(response, { 'valid page': (r) => r.status === 200 && Array.isArray(r.json('rows')) });
  sleep(1);
}
