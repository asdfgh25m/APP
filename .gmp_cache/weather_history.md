# Return up to 24 hours of hourly historical weather data for a set of latitude/longitude coordinates.

## Overview

The `history.hours:lookup` endpoint returns up to 24 hours of hourly historical
weather data at a given location, starting from the last hour and moving
backward in time.

## Endpoint

```http
GET https://weather.googleapis.com/v1/history/hours:lookup
```

## Request Parameters

Pass the following query parameters in the request URL:

Parameter            | Type      | Required | Description
:------------------- | :-------- | :------- | :----------
`key`                | `string`  | **Yes**  | Your Google Maps Platform API key.
`location.latitude`  | `number`  | **Yes**  | The latitude coordinate of the location.
`location.longitude` | `number`  | **Yes**  | The longitude coordinate of the location.
`hours`              | `integer` | No       | The total number of historical hours to retrieve (up to `24`). Defaults to `24`.
`pageSize`           | `integer` | No       | The number of hours to return per page. Defaults to `24`.
`pageToken`          | `string`  | No       | The `nextPageToken` string returned from a previous paginated response to retrieve the next page of results.

## Required Headers

When making REST API requests, include the usage attribution header:

```http
X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1
```

## Code Examples

### Basic Request (Last 3 Hours)

```bash
curl -X GET "https://weather.googleapis.com/v1/history/hours:lookup?key=YOUR_API_KEY&location.latitude=37.4220&location.longitude=-122.0841&hours=3" \
  -H "X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1"
```

### Paginated Request

Request 8 hours of historical data with 5 hours returned per page:

```bash
# Page 1
curl -X GET "https://weather.googleapis.com/v1/history/hours:lookup?key=YOUR_API_KEY&location.latitude=37.4220&location.longitude=-122.0841&hours=8&pageSize=5" \
  -H "X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1"

# Page 2 (using nextPageToken from Page 1 response)
curl -X GET "https://weather.googleapis.com/v1/history/hours:lookup?key=YOUR_API_KEY&location.latitude=37.4220&location.longitude=-122.0841&hours=8&pageSize=5&pageToken=ChYKEgm8dJMYBLZCQL0xvc19BbmdlbGVz" \
  -H "X-Goog-Maps-Solution-ID: gmp_git_agentskills_v1"
```

### JavaScript (`fetch`)

```javascript
async function getHourlyHistory(lat, lng, hours = 24) {
  const apiKey = 'YOUR_API_KEY';
  const url = new URL('https://weather.googleapis.com/v1/history/hours:lookup');
  url.searchParams.append('key', apiKey);
  url.searchParams.append('location.latitude', lat);
  url.searchParams.append('location.longitude', lng);
  url.searchParams.append('hours', hours);

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: {
      'X-Goog-Maps-Solution-ID': 'gmp_git_agentskills_v1'
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }

  return await response.json();
}
```

## Response Structure

The JSON response contains:

-   `historyHours`: An array of hourly weather record objects ordered backward
    from the most recent hour. Each object contains:
    -   `interval`: `{ startTime, endTime }` in ISO 8601 UTC format.
    -   `displayDateTime`: `{ year, month, day, hours, utcOffset }` representing
        local time at the coordinate.
    -   `isDaytime`: Boolean indicating if the interval occurred during daylight
        hours.
    -   `weatherCondition`: `{ iconBaseUri, description: { text, languageCode },
        type }`.
    -   `temperature`, `feelsLikeTemperature`, `dewPoint`, `heatIndex`,
        `windChill`, `wetBulbTemperature`: `{ degrees, unit }`.
    -   `relativeHumidity`: Integer percentage.
    -   `uvIndex`: Integer.
    -   `precipitation`: `{ probability: { percent, type }, qpf: { quantity,
        unit } }`.
    -   `thunderstormProbability`: Integer percentage.
    -   `airPressure`: `{ meanSeaLevelMillibars }`.
    -   `wind`: `{ direction: { degrees, cardinal }, speed: { value, unit },
        gust: { value, unit } }`.
    -   `visibility`: `{ distance, unit }`.
    -   `cloudCover`: Integer percentage.
    -   `iceThickness`: `{ thickness, unit }`.
-   `timeZone`: `{ id }` (e.g., `"America/Los_Angeles"`).
-   `nextPageToken`: (Optional) String token present if additional pages remain.

### Example Response

```json
{
  "historyHours": [
    {
      "interval": {
        "startTime": "2025-02-12T22:00:00Z",
        "endTime": "2025-02-12T23:00:00Z"
      },
      "displayDateTime": {
        "year": 2025,
        "month": 2,
        "day": 12,
        "hours": 14,
        "utcOffset": "-28800s"
      },
      "isDaytime": true,
      "weatherCondition": {
        "iconBaseUri": "https://maps.gstatic.com/weather/v1/cloudy",
        "description": {
          "text": "Cloudy",
          "languageCode": "en"
        },
        "type": "CLOUDY"
      },
      "temperature": {
        "degrees": 12.4,
        "unit": "CELSIUS"
      },
      "feelsLikeTemperature": {
        "degrees": 12.4,
        "unit": "CELSIUS"
      },
      "dewPoint": {
        "degrees": 6.1,
        "unit": "CELSIUS"
      },
      "heatIndex": {
        "degrees": 12.4,
        "unit": "CELSIUS"
      },
      "windChill": {
        "degrees": 12.4,
        "unit": "CELSIUS"
      },
      "wetBulbTemperature": {
        "degrees": 9.1,
        "unit": "CELSIUS"
      },
      "relativeHumidity": 65,
      "uvIndex": 1,
      "precipitation": {
        "probability": {
          "percent": 10,
          "type": "RAIN"
        },
        "qpf": {
          "quantity": 0,
          "unit": "MILLIMETERS"
        }
      },
      "thunderstormProbability": 0,
      "airPressure": {
        "meanSeaLevelMillibars": 1010.4
      },
      "wind": {
        "direction": {
          "degrees": 135,
          "cardinal": "SOUTHEAST"
        },
        "speed": {
          "value": 3,
          "unit": "KILOMETERS_PER_HOUR"
        },
        "gust": {
          "value": 6,
          "unit": "KILOMETERS_PER_HOUR"
        }
      },
      "visibility": {
        "distance": 16,
        "unit": "KILOMETERS"
      },
      "cloudCover": 95,
      "iceThickness": {
        "thickness": 0,
        "unit": "MILLIMETERS"
      }
    }
  ],
  "timeZone": {
    "id": "America/Los_Angeles"
  }
}
```

## Notes & Edge Cases

-   **Pagination Token Validity**: `nextPageToken` values become invalid if
    weather data is unavailable for at least one of the hours in the specified
    time period. Passing an invalid token into `pageToken` returns an error.
    Always keep `location.latitude`, `location.longitude`, `hours`, and
    `pageSize` consistent across paginated requests.
