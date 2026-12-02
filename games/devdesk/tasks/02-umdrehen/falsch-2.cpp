#include <string>

// Kopiert nur, dreht aber nicht um
std::string umdrehen(const std::string& text) {
    std::string ergebnis;
    for (char c : text) ergebnis += c;
    return ergebnis;
}
