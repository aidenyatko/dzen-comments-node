import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';

export const options = {
  scenarios: {
    visits: {
      executor: 'shared-iterations',
      vus: Number(__ENV.VUS || 20),
      iterations: Number(__ENV.VISITS || 100000),
      maxDuration: '30m',
    },
  },
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    dropped_iterations: ['count==0'],
  },
};
const query = 'query Feed($before:ID!){threads(first:10,before:$before){next items{id name body}}}';
export default function () {
  const visit = exec.scenario.iterationInTest;
  const headers = { 'User-Agent': 'MarginVisit/' + visit, 'Content-Type': 'application/json' };
  if (visit % 5 === 0) {
    const variables = { before: String(1000001 - visit * 5) };
    const response = http.post(__ENV.BASE + '/graphql', JSON.stringify({ query, variables }), {
      headers,
      tags: { name: 'Cursor read' },
    });
    check(response, {
      'ten root comments': (r) => r.status === 200 && r.json('data.threads.items').length === 10,
    });
  } else {
    const response = http.get(__ENV.BASE + '/comments?page=' + (1 + (visit % 20)), {
      headers,
      tags: { name: 'Thread page' },
    });
    check(response, {
      'complete page': (r) =>
        r.status === 200 && r.json('count') === 200000 && r.json('rows').length === 25,
    });
  }
}
