# DRIVEPLUS SYSTEM ARCHITECTURE & ENGINEERING SPECIFICATION
**Project:** DrivePlus - Real-Time Multi-Stop Ride-Hailing & Carpooling Platform  
**Subsystem:** Event-Driven Parallel Spatial Dispatch Engine (Haversine Matching, Dynamic Radius, Soft Scoring)  
**Standard:** IEEE/ACM Software Architecture & Defense Presentation Grade  
**Interactive Visualizer:** Open [diagrams.html](file:///c:/Users/ADMIN/Downloads/DrivePlus-demo/diagrams.html) or browse to `http://localhost:5050/diagrams`.

---

## TABLE OF CONTENTS
1. [Diagram 1: System Architecture Diagram (Hybrid 4-Tier Topology)](#1-system-architecture-diagram)
2. [Diagram 2: Physical Entity-Relationship Diagram (ERD)](#2-physical-entity-relationship-diagram-erd)
3. [Diagram 3: Sequence Diagram (Multi-Stop, 15s Failover & Atomic Accept)](#3-sequence-diagram)
4. [Diagram 4: Platform Use Case Diagram](#4-platform-use-case-diagram)
5. [Diagram 5: Deployment & Network Protocol Diagram](#5-deployment--network-protocol-diagram)
6. [Diagram 6: Backend Module & Database RPC Diagram](#6-backend-module--database-rpc-diagram)
7. [Diagram 7: Finite State Machine Diagram (Order Lifecycle)](#7-finite-state-machine-diagram-order-lifecycle)
8. [Thesis Defense Guide & Committee Q&A Defense Script](#8-thesis-defense-guide--committee-qa-defense-script)

---

## 1. SYSTEM ARCHITECTURE DIAGRAM

```mermaid
flowchart TB
    classDef client fill:#f0f9ff,stroke:#0284c7,stroke-width:1.5px,color:#0369a1
    classDef gateway fill:#faf5ff,stroke:#9333ea,stroke-width:1.5px,color:#6b21a8
    classDef core fill:#f0fdf4,stroke:#16a34a,stroke-width:1.5px,color:#15803d
    classDef external fill:#fffbeb,stroke:#d97706,stroke-width:1.5px,color:#92400e

    subgraph TIER1 ["1. CLIENT & OPERATIONS LAYER"]
        PA["Passenger App<br/>React Native / Expo (:8085)"]:::client
        DA["Driver App<br/>React Native / Expo (:8082)"]:::client
        AC["Admin Web Console<br/>React 19 + Vite + Tailwind (:8084)"]:::client
        NOC["Visual Fleet Simulator<br/>Node HTTP + MapLibre (:5050)"]:::client
    end

    subgraph TIER2 ["2. NODE.JS BACKEND GATEWAY (:4000)"]
        API["Express.js API Gateway<br/>JWT Auth, Fare/Hire Quote, Goong Proxy"]:::gateway
        WORKER["Dispatch Worker Daemon (5s Loop)<br/>expire_offers, dispatch_due, cancel_unmatched"]:::gateway
    end

    subgraph TIER3 ["3. SUPABASE BACKEND PLATFORM (BaaS + POSTGRESQL 15)"]
        POSTGREST["PostgREST & RPC API<br/>RLS-Enforced Queries & Calls"]:::core
        AUTH["GoTrue Auth & Storage<br/>JWT Policies & booking-proofs Bucket"]:::core
        REALTIME["Supabase Realtime Broker<br/>WebSocket WAL CDC Stream"]:::core

        subgraph ENGINE ["In-Database PL/pgSQL Dispatch Engine"]
            RPC["dispatch_booking() & Triggers<br/>Haversine Distance, Dynamic Radius, Soft Score"]:::core
            LOCK["Atomic Concurrency Guard<br/>Partial Unique Index & FOR UPDATE SKIP LOCKED"]:::core
        end

        DB[("PostgreSQL 15 Database<br/>profiles, drivers, bookings, booking_offers, wallets")]:::core
    end

    subgraph TIER4 ["4. EXTERNAL MAPS & ROUTING CLOUD"]
        GOONG["Goong Maps Cloud Platform<br/>RSAPI Direction / Place & Vector Map Tiles CDN"]:::external
    end

    PA -->|"HTTPS REST (/bookings, /maps)"| API
    DA -->|"PostgREST / RPC (RLS)"| POSTGREST
    AC -->|"PostgREST / RPC (RLS)"| POSTGREST
    NOC -->|"Service Role RPC"| ENGINE

    PA -.->|"WSS Realtime / Auth"| REALTIME
    DA -.->|"WSS (15s Offer Push)"| REALTIME
    AC -.->|"WSS (Live Fleet Sync)"| REALTIME

    API -->|"Verify JWT"| AUTH
    API -->|"Booking & Pricing Queries"| DB
    API -->|"HTTPS Proxy (GOONG_API_KEY)"| GOONG
    WORKER -->|"5s Tick RPCs"| ENGINE
    NOC -.->|"Direction Matrix"| GOONG

    POSTGREST -->|"Read / Write"| DB
    RPC -->|"Evaluate & Guard"| LOCK
    LOCK -->|"Persist Offer"| DB
    DB -->|"WAL CDC Stream"| REALTIME
```

### Architectural Key Takeaways
- **True Hybrid Architecture:** `Passenger App (:8085)` calls `Express (:4000)` for fare quoting, multi-stop route computation, and Goong RSAPI proxying, while `Driver App (:8082)` and `Admin Web (:8084)` interact directly with Supabase PostgREST/RPC/Storage secured by Row-Level Security (RLS).
- **In-Database PL/pgSQL Haversine Matching:** `dispatch_booking()` computes distances natively in PostgreSQL via `driver_distance_km()`, applies dynamic radius expansion (`3km -> 5km -> 8km`), and writes offers guarded by partial unique indexes.
- **Change Data Capture (CDC):** Supabase Realtime streams transactional WAL changes directly over WebSockets (`postgres_changes`), eliminating client polling.

---

## 2. PHYSICAL ENTITY-RELATIONSHIP DIAGRAM (ERD)

```mermaid
erDiagram
    PROFILES ||--o| DRIVERS : "extends"
    PROFILES ||--o{ BOOKINGS : "requests"
    DRIVERS ||--o{ BOOKINGS : "fulfills"
    BOOKINGS ||--o{ BOOKING_OFFERS : "cascades"
    DRIVERS ||--o{ BOOKING_OFFERS : "receives"
    BOOKINGS ||--o{ BOOKING_HANDOVERS : "documents"
    BOOKINGS ||--o| BOOKING_RATINGS : "evaluates"
    DRIVERS ||--o| WALLETS : "owns"

    PROFILES {
        uuid id PK "Auth User UID"
        string email "User email"
        string phone "Phone number"
        string full_name "Full name"
        string role "user | driver | admin"
        timestamptz created_at "Created timestamp"
    }

    DRIVERS {
        uuid id PK "Driver UID (FK profiles.id)"
        string vehicle_make "Brand (e.g. Toyota)"
        string vehicle_model "Model (e.g. Vios)"
        string vehicle_plate "Plate (e.g. 29A-888.88)"
        string vehicle_type "car_4 | car_7 | car_16"
        string status "pending | approved | suspended"
        boolean is_online "Online availability"
        float lat "GPS latitude"
        float lng "GPS longitude"
        timestamptz location_updated_at "GPS heartbeat"
    }

    BOOKINGS {
        uuid id PK "Booking UUID"
        uuid user_id FK "Passenger UID"
        uuid driver_id FK "Assigned Driver UID"
        string service_type "car | hire_driver"
        string car_type "4seats | 7seats | 16seats"
        string status "pending | accepted | arrived | in_progress | completed | cancelled"
        string pickup_address "Main origin"
        float pickup_lat "Origin latitude"
        float pickup_lng "Origin longitude"
        string dropoff_address "Final destination"
        jsonb stops "Intermediate waypoints JSONB"
        float distance_km "Goong route distance"
        decimal estimated_price "Calculated fare"
        timestamptz requeued_at "Wait-time carryover timestamp"
    }

    BOOKING_OFFERS {
        uuid id PK "Offer UUID"
        uuid booking_id FK "Booking UUID"
        uuid driver_id FK "Candidate Driver UID"
        string status "pending | accepted | declined | expired | cancelled"
        float score "Soft Score value"
        timestamptz expires_at "Deadline (created + 15s)"
        timestamptz responded_at "Response timestamp"
    }

    BOOKING_HANDOVERS {
        uuid id PK "Handover UUID"
        uuid booking_id FK "Booking UUID"
        uuid driver_id FK "Driver UID"
        string phase "pickup | return"
        jsonb photo_urls "Supabase Storage URLs"
        int odometer "Vehicle mileage"
    }

    BOOKING_RATINGS {
        uuid id PK "Rating UUID"
        uuid booking_id FK "Booking UUID"
        uuid driver_id FK "Driver UID"
        int rating "Score 1 to 5"
        string comment "Feedback comment"
    }

    WALLETS {
        uuid id PK "Wallet UUID"
        uuid driver_id FK "Driver UID"
        decimal balance "Available VND balance"
    }
```

---

## 3. SEQUENCE DIAGRAM

```mermaid
sequenceDiagram
    autonumber
    actor Customer as "Passenger App (:8085)"
    participant API as "Express Gateway (:4000)"
    participant Goong as "Goong RSAPI"
    participant DB as "PostgreSQL + PL/pgSQL"
    participant Worker as "Dispatch Worker (5s)"
    participant RT as "Supabase Realtime (WSS)"
    actor Driver1 as "Top 1 Driver (:8082)"
    actor Driver2 as "Top 2 Driver (:8082)"

    Note over Customer,Driver1: PHASE 1: Multi-Stop Quote, Booking & Instant Trigger Dispatch
    Customer->>API: 1. POST /bookings (Pickup, Stops JSONB, Dropoff)
    activate API
    API->>Goong: 2. GET /Direction per leg (Multi-stop waypoints)
    Goong-->>API: 3. Total distance_km, duration & polyline
    API->>API: 4. calcFare() with pricing_rules & surges
    API->>DB: 5. INSERT INTO bookings (status: 'pending')
    activate DB
    Note over DB: Trigger bookings_dispatch_on_insert fires<br/>dispatch_booking(new.id) immediately in parallel<br/>Haversine driver_distance_km <= radius (3-5-8km)<br/>Soft Score = (0.6*(1-d/R) + 0.4*(Rating/5))*Boost - Penalty
    DB->>DB: 6. INSERT INTO booking_offers (Top 1, status: 'pending', +15s)
    deactivate DB
    API-->>Customer: 7. HTTP 201 Booking Created (Searching drivers...)
    deactivate API

    DB->>RT: 8. WAL CDC Event (booking_offers INSERT)
    RT->>Driver1: 9. WSS Push (postgres_changes): 15s Offer Modal

    Note over Driver1,Driver2: PHASE 2: Decline or 15s Expiry & Failover to Top 2
    alt Driver 1 Declines
        Driver1->>DB: 10a. RPC decline_offer(offer_id) -> status = 'declined'
    else 15s Window Expires
        Worker->>DB: 10b. RPC expire_offers() -> status = 'expired'
    end
    activate DB
    Note over DB: Re-run dispatch_booking() excluding prior candidates<br/>Select Top 2 Candidate (Partial Unique Index safe)
    DB->>DB: 11. INSERT INTO booking_offers (Top 2, status: 'pending', +15s)
    deactivate DB
    DB->>RT: 12. WAL CDC Event: New Offer for Top 2
    RT->>Driver2: 13. WSS Push: 15s Offer Modal

    Note over Driver2,Customer: PHASE 3: Atomic Acceptance via accept_offer()
    Driver2->>DB: 14. RPC accept_offer(offer_id)
    activate DB
    Note over DB: Atomic CAS & Row Lock on bookings + booking_offers<br/>Sets booking.status = 'accepted', driver_id = Driver2
    DB-->>Driver2: 15. Confirm Accepted Booking
    DB->>RT: 16. WAL CDC Event (bookings UPDATE)
    deactivate DB
    RT-->>Customer: 17. WSS Update: Driver Matched & En Route
```

---

## 4. PLATFORM USE CASE DIAGRAM

```mermaid
flowchart LR
    subgraph ACTORS ["SYSTEM ACTORS"]
        P["Passenger"]
        D["Driver"]
        A["Operations Admin"]
        SYS["Dispatch Engine & Worker"]
    end

    subgraph CAPABILITIES ["DRIVEPLUS PLATFORM CAPABILITIES"]
        direction TB
        UC1(["Authenticate (Email / JWT)"])
        UC2(["Get Quote & Book Multi-Stop Ride"])
        UC3(["Calculate Goong Legs & Surge Fare"])
        UC4(["Add In-Trip Stop (POST /:id/stop)"])
        UC5(["Track Live Driver via Realtime"])
        UC6(["Rate Completed Trip"])
        UC7(["Register Driver & Toggle Online GPS"])
        UC8(["Receive 15s Timed Offer (WSS)"])
        UC9(["Accept / Decline Offer RPC"])
        UC10(["Upload Pickup/Return Handover Proofs"])
        UC11(["Parallel Event-Driven Matching & Soft Scoring"])
        UC12(["Dynamic Radius Expansion (3-5-8km)"])
        UC13(["Expire 15s Offers & Re-Dispatch Top 2"])
        UC14(["Cancel Unmatched Bookings (3 min)"])
        UC15(["Approve / Suspend Drivers & Audit Logs"])
        UC16(["Live Fleet Monitoring & Pricing Rules"])
    end

    P --> UC1
    P --> UC2
    P --> UC4
    P --> UC5
    P --> UC6

    D --> UC1
    D --> UC7
    D --> UC8
    D --> UC9
    D --> UC10

    SYS --> UC11
    SYS --> UC12
    SYS --> UC13
    SYS --> UC14

    A --> UC1
    A --> UC15
    A --> UC16

    UC2 -.->|"include"| UC3
    UC8 -.->|"extend"| UC9
    UC11 -.->|"include"| UC12
    UC13 -.->|"trigger"| UC11
```

---

## 5. DEPLOYMENT & NETWORK PROTOCOL DIAGRAM

```mermaid
flowchart TB
    classDef nodeStyle fill:#f8fafc,stroke:#334155,stroke-width:1.5px,color:#0f172a
    classDef cloudStyle fill:#f0fdf4,stroke:#16a34a,stroke-width:1.5px,color:#14532d

    subgraph CLIENT_TIER ["1. CLIENT & DEV RUNTIMES"]
        P_APP["Passenger App Runtime<br/>• Expo Go / Web (:8085)<br/>• Goong Maps JS WebView"]:::nodeStyle
        D_APP["Driver App Runtime<br/>• Expo Go / Web (:8082)<br/>• Location Tracking Service"]:::nodeStyle
        A_SPA["Admin Web SPA<br/>• React 19 + Vite (:8084)<br/>• MapLibre + Goong Tiles"]:::nodeStyle
    end

    subgraph APP_TIER ["2. NODE.JS SERVER HOST"]
        EXPRESS_NODE["Express API & Dispatch Worker (:4000)<br/>• Node.js ESM + Express 5<br/>• Routes: /bookings, /maps, /admin<br/>• 5s Background Dispatch Loop"]:::nodeStyle
        SIM_NODE["Visual Simulator Server (:5050)<br/>• Live Dispatch Controller<br/>• Diagrams Viewer (/diagrams)"]:::nodeStyle
    end

    subgraph SUPABASE_CLOUD ["3. SUPABASE MANAGED CLOUD"]
        API_CLUSTER["Supabase Edge & Services<br/>• PostgREST HTTP/2 API<br/>• GoTrue Auth + Storage (booking-proofs)<br/>• Realtime WebSocket Gateway (WSS)"]:::cloudStyle
        PG_NODE[("PostgreSQL 15 Instance<br/>• PL/pgSQL Dispatch & RPCs<br/>• RLS Policies & Triggers")]:::cloudStyle
    end

    subgraph GOONG_TIER ["4. GOONG MAPS CLOUD"]
        GOONG_API["Goong Platform (HTTPS)<br/>• rsapi.goong.io (Direction / Place)<br/>• tiles.goong.io (Vector Tiles CDN)"]:::nodeStyle
    end

    P_APP -->|"HTTP/HTTPS REST (:4000)"| EXPRESS_NODE
    P_APP -.->|"HTTPS + WSS"| API_CLUSTER
    D_APP -->|"HTTPS PostgREST / WSS"| API_CLUSTER
    A_SPA -->|"HTTPS PostgREST / WSS"| API_CLUSTER

    EXPRESS_NODE -->|"Service Role HTTPS"| API_CLUSTER
    SIM_NODE -->|"Service Role HTTPS"| API_CLUSTER
    API_CLUSTER -->|"Local Pool"| PG_NODE

    EXPRESS_NODE -->|"HTTPS (Server Key)"| GOONG_API
    SIM_NODE -.->|"HTTPS"| GOONG_API
```

---

## 6. BACKEND MODULE & DATABASE RPC DIAGRAM

```mermaid
classDiagram
    class ServerEntry {
        +cfg Config
        +admin SupabaseClient
        +start() void
    }

    class ConfigLoader {
        +int port
        +string supabaseUrl
        +string serviceKey
        +string goongKey
        +boolean dispatchWorker
        +loadConfig(env) Config
    }

    class AppFactory {
        +createApp(cfg, admin, goong) ExpressApp
    }

    class AuthMiddleware {
        +requireAuth(cfg, admin) Middleware
        +requireRole(roles) Middleware
    }

    class BookingsRouter {
        +postCreateBooking(req, res) Promise
        +postQuote(req, res) Promise
        +postQuoteHire(req, res) Promise
        +postAddStop(req, res) Promise
    }

    class MapsRouter {
        +getAutocomplete(req, res) Promise
        +getPlaceDetail(req, res) Promise
        +getDirection(req, res) Promise
    }

    class AdminRouter {
        +getPendingDrivers(req, res) Promise
        +postApproveDriver(req, res) Promise
    }

    class GoongService {
        +autocomplete(input) Promise
        +detail(placeId) Promise
        +direction(origin, destination) Promise
    }

    class PricingService {
        +calcFare(rules, distKm, surges, now, carType, stops) Object
        +calcHireFare(rule, hours, surges, now) Object
        +getPricingConfig(admin) Promise
        +getHirePricingConfig(admin) Promise
    }

    class DispatchWorker {
        -boolean running
        -int intervalMs
        +startDispatchWorker(admin, opts) Worker
        +tick() Promise
    }

    class PostgresDispatchRPC {
        <<Database RPC>>
        +dispatch_booking(p_booking_id) void
        +expire_offers() void
        +dispatch_due_bookings() void
        +cancel_unmatched_bookings(p_after) int
        +accept_offer(p_offer_id) BookingOffer
        +decline_offer(p_offer_id) void
        +driver_distance_km(lat1, lng1, lat2, lng2) float
        +dispatch_radius_km(started_at) float
    }

    ServerEntry --> ConfigLoader
    ServerEntry --> AppFactory
    ServerEntry --> DispatchWorker
    AppFactory --> AuthMiddleware
    AppFactory --> BookingsRouter
    AppFactory --> MapsRouter
    AppFactory --> AdminRouter
    BookingsRouter --> GoongService
    BookingsRouter --> PricingService
    MapsRouter --> GoongService
    DispatchWorker ..> PostgresDispatchRPC : 5s RPC Tick
```

---

## 7. FINITE STATE MACHINE DIAGRAM (ORDER LIFECYCLE)

```mermaid
stateDiagram-v2
    [*] --> Pending : POST /bookings (Trigger dispatch_booking)

    state Pending {
        [*] --> Searching_3km : Wait < 60s
        Searching_3km --> Expanding_5km : Wait 60s - 120s
        Expanding_5km --> MaxSearch_8km : Wait > 120s
    }

    Pending --> Offering : dispatch_booking() Creates Offer

    state Offering {
        [*] --> Offer_Pending : Push via Realtime (15s TTL)
        Offer_Pending --> Declined : RPC decline_offer()
        Offer_Pending --> Expired : Worker expire_offers()
    }

    Offering --> Pending : Re-dispatch Next Candidate (< 5 attempts)
    Offering --> Accepted : Driver Calls accept_offer() RPC

    Pending --> Cancelled : Unmatched 3m Timeout or User Cancels
    Offering --> Cancelled : User Cancels While Offering

    state Accepted {
        [*] --> EnRouteToPickup : Navigating to Pickup
        EnRouteToPickup --> Arrived : Driver Arrives & Pickup Handover
        Arrived --> InProgress : Multi-Stop Pickups / Main Trip
    }

    Accepted --> Pending : Driver Cancels (Sets requeued_at)
    Accepted --> Cancelled : Passenger Cancels (Fee Check)
    Arrived --> Cancelled : Cancellation After Arrival

    InProgress --> Completed : Return Handover & Trip End
    Completed --> [*] : Payment Settled & Rated
    Cancelled --> [*] : Offers Closed via Trigger
```

---

## 8. THESIS DEFENSE GUIDE & COMMITTEE Q&A DEFENSE SCRIPT

### Defense Topic 1: The Multi-Objective Soft Scoring Formulation
$$\text{Score} = \left[ 0.6 \times \left(1.0 - \frac{d}{R}\right) + 0.4 \times \left(\frac{\text{Rating}}{5.0}\right) \right] \times \text{Boost} - \text{Penalty}$$
- **Why not nearest distance alone?**  
  *Response:* Selecting solely by distance leads to poor customer retention (dispatches low-rated or serial-cancelling drivers) and starves new drivers. Our 60/40 weighting balances proximity (`driver_distance_km`), service reputation (last 10 ratings), a 1.2x boost for drivers under 20 completed trips, and an active cancellation penalty.

### Defense Topic 2: Concurrency & Anti-Double-Booking Guarantee
- **How is 0.00% Double-Booking mathematically verified?**  
  *Response:* `booking_offers` enforces partial unique indexes (`booking_offers_one_pending_per_booking` and `booking_offers_one_pending_per_driver`) paired with `EXCEPTION WHEN unique_violation THEN CONTINUE;` in `dispatch_booking()`, while `accept_offer()` atomically updates the booking and offer, and `cancel_unmatched_bookings()` uses `FOR UPDATE OF b SKIP LOCKED`.

### Defense Topic 3: Parallel Event-Driven Dispatch vs. Sequential FIFO Queue
- **"If 10 passengers book rides simultaneously, does Customer #10 have to wait in a sequential queue?"**  
  *Response:* **Absolutely not.** DrivePlus employs an **Event-Driven Concurrent Spatial Matching Architecture**. When 10 requests hit the API concurrently:
  1. Each `INSERT INTO bookings` immediately triggers `bookings_dispatch_on_insert` in its own concurrent PostgreSQL transaction.
  2. All 10 Haversine spatial searches (`driver_distance_km`) execute **in parallel**.
  3. If two concurrent passengers compete for the exact same driver, PostgreSQL's partial unique index (`booking_offers_one_pending_per_driver`) resolves the race condition in < 1ms: one passenger secures the 15s offer, while the other catches `unique_violation` and instantly cascades to Candidate Top 2 without blocking.
  4. Time-based fairness (`requeued_at`) only acts as an age-priority ordering factor during background sweeps (`dispatch_due_bookings`), never as a blocking pipeline queue.
