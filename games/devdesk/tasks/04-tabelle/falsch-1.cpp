#include <iostream>
#include <vector>

// Beide Schleifen nutzen i – Zugriff tabelle[i][i]
void tabelleAusgeben(const std::vector<std::vector<int>>& tabelle) {
    for (std::size_t i = 0; i < tabelle.size(); ++i) {
        for (std::size_t i = 0; i < tabelle.size(); ++i) {
            std::cout << tabelle[i][i] << "\n";
        }
    }
}
