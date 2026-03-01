package main

import (
	"embed"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

//go:embed templates
var content embed.FS

func ServeTemplate(w http.ResponseWriter, templateName string) error {
	templateContent, err := content.ReadFile("templates/" + templateName)
	if err != nil {
		return err
	}

	// Replace the placeholder with the environment variable
	baseUrl := os.Getenv("API_BASE_URL")
	if baseUrl == "" {
		baseUrl = "http://localhost:8080" // Default value
	}
	modifiedContent := strings.ReplaceAll(string(templateContent), "{{API_BASE_URL}}", baseUrl)

	w.Header().Set("Content-Type", "text/html")
	_, err = w.Write([]byte(modifiedContent))
	return err
}

func ServeStatic(w http.ResponseWriter, staticPath string) error {
	staticContent, err := content.ReadFile("templates" + staticPath)
	if err != nil {
		return err
	}
	ext := filepath.Ext(staticPath)
	switch ext {
	case ".js":
		w.Header().Set("Content-Type", "application/javascript")
	case ".css":
		w.Header().Set("Content-Type", "text/css")
	case ".woff", ".woff2":
		w.Header().Set("Content-Type", "font/"+ext[1:])
	case ".ttf":
		w.Header().Set("Content-Type", "font/ttf")
	case ".eot":
		w.Header().Set("Content-Type", "application/vnd.ms-fontobject")
	case ".svg":
		w.Header().Set("Content-Type", "image/svg+xml")
	case ".png":
		w.Header().Set("Content-Type", "image/png")
	case ".ico":
		w.Header().Set("Content-Type", "image/x-icon")
	case ".json":
		w.Header().Set("Content-Type", "application/json")
	}
	_, err = w.Write(staticContent)
	return err
}

func main() {
	// Serve index.html at /
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		if err := ServeTemplate(w, "index.html"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve template: %v", err)
			http.Error(w, "Failed to serve template", http.StatusInternalServerError)
			return
		}
	})

	// Serve table.html at /table
	http.HandleFunc("/table", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/table" {
			http.NotFound(w, r)
			return
		}
		if err := ServeTemplate(w, "table.html"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve template: %v", err)
			http.Error(w, "Failed to serve template", http.StatusInternalServerError)
			return
		}
	})

	// Serve settings.html at /settings
	http.HandleFunc("/settings", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/settings" {
			http.NotFound(w, r)
			return
		}
		if err := ServeTemplate(w, "settings.html"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve template: %v", err)
			http.Error(w, "Failed to serve template", http.StatusInternalServerError)
			return
		}
	})

	// Serve static files
	http.HandleFunc("/fa.min.css", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, "/fa.min.css"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	http.HandleFunc("/style.css", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, "/style.css"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	http.HandleFunc("/chart.min.js", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, "/chart.min.js"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	http.HandleFunc("/functions.js", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, "/functions.js"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	http.HandleFunc("/sw.js", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, "/sw.js"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	http.HandleFunc("/manifest.json", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, "/manifest.json"); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	// Serve PWA icons
	http.HandleFunc("/pwa/", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, r.URL.Path); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	// Serve webfonts
	http.HandleFunc("/webfonts/", func(w http.ResponseWriter, r *http.Request) {
		if err := ServeStatic(w, r.URL.Path); err != nil {
			log.Printf("HTTP ERROR: Failed to serve static file: %v", err)
			http.Error(w, "Failed to serve static file", http.StatusInternalServerError)
			return
		}
	})

	log.Println("Starting frontend server on port 5000...")
	if err := http.ListenAndServe(":5000", nil); err != nil {
		log.Fatalf("Server failed to start: %v", err)
	}
}