package app

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSyncSnapshotRoundTrip(t *testing.T) {
	handler := NewHandler(NewMemoryStore())

	getBefore := httptest.NewRecorder()
	handler.ServeHTTP(getBefore, httptest.NewRequest(http.MethodGet, "/sync", nil))
	if getBefore.Code != http.StatusOK {
		t.Fatalf("GET /sync before save status = %d", getBefore.Code)
	}
	if body := getBefore.Body.String(); body != "null\n" {
		t.Fatalf("GET /sync before save body = %q", body)
	}

	payload := AppState{
		Residents: []Resident{{ID: "nic", Name: "Nic", Color: "#2563eb"}},
		Availability: []AvailabilityEntry{{
			ResidentID: "nic",
			Date:       "2026-07-12",
			Period:     PeriodMorning,
			Status:     StatusGreen,
		}},
		Phases: []BuildPhase{{ID: "phase-1", Title: "Dach", Status: "active"}},
		Tasks:  []Task{{ID: "task-1", PhaseID: "phase-1", Title: "Ziegel", Status: "planned"}},
		Hours: []HourEntry{{
			ID:         "hour-1",
			ResidentID: "nic",
			PhaseID:    "phase-1",
			TaskID:     "task-1",
			Date:       "2026-07-12",
			Hours:      2,
		}},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}

	put := httptest.NewRecorder()
	handler.ServeHTTP(put, httptest.NewRequest(http.MethodPut, "/sync", bytes.NewReader(body)))
	if put.Code != http.StatusOK {
		t.Fatalf("PUT /sync status = %d body = %s", put.Code, put.Body.String())
	}

	var saved AppState
	if err := json.NewDecoder(put.Body).Decode(&saved); err != nil {
		t.Fatal(err)
	}
	if saved.SavedAt == "" {
		t.Fatal("saved snapshot missing SavedAt")
	}
	if len(saved.Availability) != 1 || saved.Availability[0].Status != StatusGreen {
		t.Fatalf("saved availability = %#v", saved.Availability)
	}
	if len(saved.Phases) != 1 || saved.Tasks[0].PhaseID != saved.Phases[0].ID {
		t.Fatalf("saved phase/task hierarchy = phases %#v tasks %#v", saved.Phases, saved.Tasks)
	}

	getAfter := httptest.NewRecorder()
	handler.ServeHTTP(getAfter, httptest.NewRequest(http.MethodGet, "/sync", nil))
	if getAfter.Code != http.StatusOK {
		t.Fatalf("GET /sync after save status = %d", getAfter.Code)
	}

	var loaded AppState
	if err := json.NewDecoder(getAfter.Body).Decode(&loaded); err != nil {
		t.Fatal(err)
	}
	if loaded.SavedAt != saved.SavedAt {
		t.Fatalf("loaded SavedAt = %q, want %q", loaded.SavedAt, saved.SavedAt)
	}
}

func TestSyncKeepsPhaseDependencies(t *testing.T) {
	handler := NewHandler(NewMemoryStore())
	payload := AppState{
		Phases: []BuildPhase{
			{ID: "a", Title: "Architekturbüro wählen", Status: "planned", StartDate: "2027-01-15", EndDate: "2027-03-31"},
			{ID: "b", Title: "Vorstudie", Status: "planned", StartDate: "2027-04-01", EndDate: "2027-07-31", DependsOn: []string{"a"}},
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	put := httptest.NewRecorder()
	handler.ServeHTTP(put, httptest.NewRequest(http.MethodPut, "/sync", bytes.NewReader(body)))
	if put.Code != http.StatusOK {
		t.Fatalf("PUT /sync status = %d body = %s", put.Code, put.Body.String())
	}
	get := httptest.NewRecorder()
	handler.ServeHTTP(get, httptest.NewRequest(http.MethodGet, "/sync", nil))
	var loaded AppState
	if err := json.NewDecoder(get.Body).Decode(&loaded); err != nil {
		t.Fatal(err)
	}
	if len(loaded.Phases) != 2 || len(loaded.Phases[1].DependsOn) != 1 || loaded.Phases[1].DependsOn[0] != "a" {
		t.Fatalf("dependencies lost: %+v", loaded.Phases)
	}
}
