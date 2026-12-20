declare namespace GeoJSON {
  type Position = [number, number] | [number, number, number];

  interface Point {
    type: 'Point';
    coordinates: [number, number];
  }

  interface LineString {
    type: 'LineString';
    coordinates: [number, number][];
  }

  interface Polygon {
    type: 'Polygon';
    coordinates: [number, number][][];
  }

  type Geometry = Point | LineString | Polygon;

  type GeoJsonProperties = Record<string, any> | null;

  interface Feature<G extends Geometry = Geometry, P = GeoJsonProperties> {
    type: 'Feature';
    geometry: G;
    properties: P;
    id?: string | number;
  }

  interface FeatureCollection<G extends Geometry = Geometry, P = GeoJsonProperties> {
    type: 'FeatureCollection';
    features: Feature<G, P>[];
  }
}
